#!/usr/bin/env python3
# Chạy Wan 2.2 TI2V-5B (diffusers) trên Kaggle GPU T4 (fp16), mỗi GPU một tiến trình.
# Dùng: python wan_run.py all  (tải mô hình -> mã hóa câu lệnh -> chia việc cho các GPU)
# Biến môi trường:
#   WAN_JOBS=<tệp việc .json>
#   WAN_ONLY=id1,id2   chỉ chạy các cảnh này (thử 1 cảnh trước khi chạy cả lô)
#   WAN_STEPS=4        ghi đè số bước khử nhiễu (thử bộ nhớ nhanh; bộ nhớ không phụ thuộc số bước)
#   WAN_SEED_CONG=7    cộng vào seed của mọi cảnh (chạy lại cảnh hỏng với seed khác)
# Sửa 8/12/2026 12h: lô 1280x704x121 khung hết bộ nhớ T4 16 GB (OOM 1.88 GiB ở bước khử nhiễu đầu).
#   -> mặc định "offload": "group": trọng số transformer để trên RAM, nạp từng khối lên GPU khi tính,
#      chừa chỗ cho phần tính toán. "offload": "none" là cách cũ (cả transformer trên GPU).
#   -> tiến trình con lỗi thì ghi traceback vào log.txt; main báo LOI và thoát mã 1 (ô Kaggle báo lỗi,
#      không còn ghi "successful" khi không ra video).
# Sửa 8/12/2026 12h20: ghi RAM còn trống sau khi nạp transformer (hai tiến trình cùng giữ trọng số trên RAM).
# Sửa 8/12/2026 19h: lô THĐ v2 hai tiến trình bị giết (-9, hết RAM) -> giữ phần lớn khối transformer trên GPU
#   ("resident_blocks": "auto" hoặc số khối), chỉ khối còn lại để trên RAM; lệch giờ nạp 120 giây.
# Sửa 9/12/2026 5h: nhóm cảnh thứ hai vẫn hết RAM (khởi động lại nhân) -> mỗi nhóm cảnh một tiến trình riêng
#   (thoát là trả hẳn RAM), khóa tệp để mỗi lúc chỉ một tiến trình nạp transformer; WAN_K = số cảnh mỗi nhóm (mặc định 2).
# Sửa 11/12/2026 23h20 (anh: "làm đi, kém hơn 1 chút cũng được, cải thiện dần"): thêm chế độ "nhanh" = FastWan2.2-TI2V-5B
#   (FastVideo, Apache-2.0, chưng cất DMD từ chính Wan 2.2 TI2V-5B): 3 bước cố định 1000/757/522, không CFG (1 lượt/bước).
#   Chọn: biến WAN_MODEL=nhanh|goc, hoặc khóa "model" trong tệp việc, không có thì theo MAC_DINH.
#   Giải nén: "vae_dtype" fp16 (mặc định ở chế độ nhanh, nhanh hơn nhiều trên T4), ra NaN/inf thì tự giải nén lại bằng fp32.
import json, os, re, subprocess, sys, time, shutil, glob, traceback

MODELS = {"goc": "Wan-AI/Wan2.2-TI2V-5B-Diffusers",
          "nhanh": "FastVideo/FastWan2.2-TI2V-5B-FullAttn-Diffusers"}
MAC_DINH = "nhanh"  # 11/12 23h40: doi sang FastWan (anh: "kem hon 1 chut cung duoc"); WAN_MODEL=goc de chay ban cu
DMD_TS = (1000, 757, 522)
OUT = "/kaggle/working/out"
LAT = "/kaggle/working/lat"
LOG = "/kaggle/working/log.txt"
JOBS = os.environ.get("WAN_JOBS", "/kaggle/working/jobs.json")


def log(*a):
    s = time.strftime("%H:%M:%S") + " " + " ".join(str(x) for x in a)
    print(s, flush=True)
    with open(LOG, "a") as f:
        f.write(s + "\n")


def ram_free_gib():
    try:
        for line in open("/proc/meminfo"):
            if line.startswith("MemAvailable:"):
                return round(int(line.split()[1]) / 2**20, 1)
    except Exception:
        pass
    return -1


def load_cfg():
    cfg = json.load(open(JOBS))
    only = [x.strip() for x in os.environ.get("WAN_ONLY", "").split(",") if x.strip()]
    if only:
        cfg["jobs"] = [j for j in cfg["jobs"] if j["id"] in only]
        if not cfg["jobs"]:
            raise SystemExit("WAN_ONLY khong khop id nao trong " + JOBS)
    if os.environ.get("WAN_STEPS"):
        cfg["steps"] = int(os.environ["WAN_STEPS"])
        for j in cfg["jobs"]:
            j.pop("steps", None)
    return cfg


def che_do(cfg=None):
    m = os.environ.get("WAN_MODEL") or (cfg or {}).get("model") or MAC_DINH
    if m not in MODELS:
        m = "nhanh" if "FastWan" in m else "goc"
    return m


def model_dir(cfg=None):
    best = max(["/tmp", "/kaggle/temp", "/root"], key=lambda p: shutil.disk_usage(p).free if os.path.isdir(p) else 0)
    return os.path.join(best, "fastwan22_5b" if che_do(cfg) == "nhanh" else "wan22_5b")


def download(cfg=None):
    from huggingface_hub import snapshot_download
    d = model_dir(cfg)
    repo = MODELS[che_do(cfg)]
    log("tai mo hinh", repo, "vao", d, "trong", shutil.disk_usage(os.path.dirname(d)).free // 2**30, "GB")
    t = time.time()
    kw = {"allow_patterns": ["*.json", "*.safetensors", "*.model", "tokenizer/*"]} if che_do(cfg) == "nhanh" else {}
    snapshot_download(repo, local_dir=d, max_workers=16, **kw)
    log("tai xong", int(time.time() - t), "giay")
    return d


def so_k(cfg):
    # Số cảnh mỗi nhóm (mỗi nhóm nạp transformer một lần). Chế độ nhanh: khử nhiễu chỉ vài phút nên gom 4 cảnh/nhóm.
    return int(os.environ.get("WAN_K", 4 if che_do(cfg) == "nhanh" else 2))


def dmd(tr, emb, H, W, F, g, ts=DMD_TS):
    # Khử nhiễu DMD như FastVideo: mỗi mốc t đoán thẳng video sạch x0 = x_t - sigma*v (sigma = t/1000),
    # chưa phải mốc cuối thì trộn lại nhiễu mới ở mốc kế tiếp. Không CFG.
    import torch
    zc = tr.config.in_channels
    Fl, Hl, Wl = (F - 1) // 4 + 1, H // 16, W // 16
    p = tr.config.patch_size
    seq = (Fl // p[0]) * (Hl // p[1]) * (Wl // p[2])
    lat = torch.randn((1, zc, Fl, Hl, Wl), generator=g, device=g.device, dtype=torch.float32)
    for i, t in enumerate(ts):
        s = t / 1000.0
        tt = torch.full((1, seq), float(t), device=lat.device, dtype=torch.float32)
        with torch.no_grad():
            v = tr(hidden_states=lat.to(tr.dtype), timestep=tt, encoder_hidden_states=emb.to(tr.dtype),
                   return_dict=False)[0].float()
        x0 = lat - s * v
        if i < len(ts) - 1:
            s2 = ts[i + 1] / 1000.0
            n = torch.randn(lat.shape, generator=g, device=lat.device, dtype=torch.float32)
            lat = (1 - s2) * x0 + s2 * n
        else:
            lat = x0
    return lat


def encode(d, jobs, cfg):
    import torch
    from transformers import AutoTokenizer, UMT5EncoderModel
    from diffusers import WanPipeline
    t = time.time()
    tok = AutoTokenizer.from_pretrained(d, subfolder="tokenizer")
    dev = "cpu"
    try:
        a = torch.ones(64, 64, dtype=torch.bfloat16, device="cuda:0")
        torch.cuda.synchronize(); _ = (a @ a).sum().item()
        dev = "cuda:0"
    except Exception as ex:
        log("GPU khong chay bf16, ma hoa tren CPU:", ex)
    te = UMT5EncoderModel.from_pretrained(d, subfolder="text_encoder",
                                          torch_dtype=torch.bfloat16 if dev != "cpu" else torch.float32).to(dev)
    log("ma hoa tren", dev)
    p = WanPipeline(tokenizer=tok, text_encoder=te, vae=None, scheduler=None, transformer=None)
    texts = [cfg["neg"]] + [cfg["style"] + j["prompt"] for j in jobs]
    os.makedirs(LAT, exist_ok=True)
    with torch.no_grad():
        for i in range(0, len(texts), 4):
            e = p._get_t5_prompt_embeds(texts[i:i + 4], max_sequence_length=512, device=torch.device(dev), dtype=torch.float32)
            for k in range(e.shape[0]):
                name = "neg" if i + k == 0 else jobs[i + k - 1]["id"]
                torch.save(e[k:k + 1].cpu(), f"{LAT}/emb_{name}.pt")
    if not torch.isfinite(e).all():
        log("CANH BAO: embed co NaN/inf")
    del te, p
    torch.cuda.empty_cache()
    log("ma hoa", len(texts), "cau lenh xong", int(time.time() - t), "giay")


def so_khoi_giu_tren_gpu(tr, cfg, dev):
    # Giữ bớt khối transformer luôn nằm trên GPU để mỗi tiến trình chỉ để phần còn lại trên RAM
    # (8/12 18h: hai tiến trình cùng để cả transformer 10 GB trên RAM 31 GB thì bị hệ thống giết, mã -9).
    # Ngân sách = bộ nhớ GPU - 1 GiB nền - đỉnh khử nhiễu (5,7 GiB đo ở 1280x704x121) x 1,35 - phần không phải khối.
    import torch
    n = len(tr.blocks)
    v = cfg.get("resident_blocks", "auto")
    if v != "auto":
        return max(0, min(n, int(v)))
    blk = sum(p.numel() * p.element_size() for p in tr.blocks[0].parameters())
    ngoai = sum(p.numel() * p.element_size() for name, p in tr.named_parameters() if not name.startswith("blocks."))
    tong = torch.cuda.get_device_properties(dev).total_memory
    dinh = float(cfg.get("peak_gib", 5.7)) * 1.35 * 2**30
    ngan_sach = tong - 2**30 - dinh - ngoai
    return max(0, min(n, int(ngan_sach // blk)))


class khoa_nap:
    # 9/12/2026 4h31: phiên tương tác bị khởi động lại vì hết RAM khi GPU 1 nạp transformer cho nhóm cảnh thứ hai
    # trong lúc GPU 0 đang giải nén (RAM còn 2,5 GiB). Khóa tệp: mỗi lúc chỉ một tiến trình nạp, nạp xong mới nhả.
    def __init__(self, rank):
        self.rank = rank
    def __enter__(self):
        import fcntl
        self.f = open("/kaggle/working/.khoa_nap", "w")
        t = time.time()
        fcntl.flock(self.f, fcntl.LOCK_EX)
        if time.time() - t > 5:
            log(f"[gpu{self.rank}] cho nap {int(time.time() - t)} giay, RAM con {ram_free_gib()} GiB")
    def __exit__(self, *a):
        import fcntl, gc
        gc.collect()
        fcntl.flock(self.f, fcntl.LOCK_UN)
        self.f.close()


def load_transformer(d, cfg, rank):
    import torch
    from diffusers import WanTransformer3DModel
    tr = WanTransformer3DModel.from_pretrained(d, subfolder="transformer", torch_dtype=torch.float16)
    mode = cfg.get("offload", "group")
    if mode == "group":
        from diffusers.hooks import apply_group_offloading
        dev = torch.device("cuda")
        k = so_khoi_giu_tren_gpu(tr, cfg, dev)
        kw = dict(onload_device=dev, offload_device=torch.device("cpu"),
                  offload_type="block_level", num_blocks_per_group=int(cfg.get("blocks_per_group", 1)),
                  use_stream=bool(cfg.get("use_stream", False)))
        # Phần không phải khối + k khối đầu: chuyển hẳn lên GPU. Các khối còn lại: nạp từng khối khi tính.
        for name, child in tr.named_children():
            if name != "blocks":
                child.to(dev)
        for name, p in list(tr.named_parameters(recurse=False)):
            p.data = p.data.to(dev)
        for name, b in list(tr.named_buffers(recurse=False)):
            setattr(tr, name, b.to(dev))
        for blk in tr.blocks[:k]:
            blk.to(dev)
        duoi = list(tr.blocks[k:])
        if duoi:
            giu = torch.nn.Module()
            giu.blocks = torch.nn.ModuleList(duoi)
            apply_group_offloading(giu, **kw)
        import gc
        gc.collect()
        log(f"[gpu{rank}] transformer: {k}/{len(tr.blocks)} khoi giu tren GPU, {len(duoi)} khoi nap tung khoi tu RAM;"
            f" GPU dang dung {torch.cuda.memory_allocated() / 2**30:.1f} GiB, RAM con {ram_free_gib()} GiB")
    else:
        tr = tr.to("cuda")
    return tr


def worker(rank, ngpu, chunk_idx=None):
    import torch, diffusers
    from diffusers import WanPipeline, AutoencoderKLWan
    from diffusers.video_processor import VideoProcessor
    from diffusers.utils import export_to_video
    # Trọng số có thể nằm trên CPU (group offload): luôn tính trên GPU.
    WanPipeline._execution_device = property(lambda self: torch.device("cuda"))
    cfg = load_cfg()
    nhanh = che_do(cfg) == "nhanh"
    jobs = [j for i, j in enumerate(cfg["jobs"]) if i % ngpu == rank]
    K = so_k(cfg)
    if chunk_idx is not None:  # nhóm cảnh tính trên danh sách đầy đủ của GPU này, trước khi bỏ cảnh đã có mp4
        jobs = jobs[chunk_idx * K:(chunk_idx + 1) * K]
    jobs = [j for j in jobs if not os.path.exists(f"{OUT}/{j['id']}.mp4")]
    d = model_dir(cfg)
    mi = json.load(open(f"{d}/model_index.json"))
    sched_cls = getattr(diffusers, mi["scheduler"][1])
    if chunk_idx is None:
        time.sleep(rank * 120)  # lệch giờ nạp để hai tiến trình không cùng giữ cả mô hình trên RAM
    H, W, F = cfg.get("h", 704), cfg.get("w", 1280), cfg.get("frames", 121)
    steps, gs = cfg.get("steps", 40), cfg.get("guidance", 5.0)
    if nhanh:
        steps, gs = len(DMD_TS), 1.0
    log(f"[gpu{rank}] {len(jobs)} canh, {W}x{H}, {F} khung, {steps} buoc" + (" (FastWan DMD)" if nhanh else ""))
    neg = torch.load(f"{LAT}/emb_neg.pt")
    for c in range(0, len(jobs), K):  # chế độ nhóm (9/12): jobs chỉ còn một nhóm, xong thì thoát để trả hẳn RAM
        chunk = jobs[c:c + K]
        t = time.time()
        with khoa_nap(rank):
            tr = load_transformer(d, cfg, rank)
        pipe = WanPipeline(tokenizer=None, text_encoder=None, vae=None,
                           scheduler=sched_cls.from_pretrained(d, subfolder="scheduler"),
                           transformer=tr, expand_timesteps=mi.get("expand_timesteps", False))
        pipe.vae_scale_factor_spatial = 16
        pipe.vae_scale_factor_temporal = 4
        pipe.set_progress_bar_config(disable=True)
        log(f"[gpu{rank}] nap transformer", int(time.time() - t), "giay")
        for j in chunk:
            t = time.time()
            torch.cuda.reset_peak_memory_stats()
            emb = torch.load(f"{LAT}/emb_{j['id']}.pt").to("cuda", torch.float16)
            g = torch.Generator("cuda").manual_seed(j.get("seed", 1234) + int(os.environ.get("WAN_SEED_CONG", 0)))
            with torch.no_grad():
                if nhanh:
                    lat = dmd(tr, emb, H, W, F, g)
                else:
                    lat = pipe(prompt_embeds=emb, negative_prompt_embeds=neg.to("cuda", torch.float16),
                               height=H, width=W, num_frames=F, num_inference_steps=j.get("steps", steps),
                               guidance_scale=gs, generator=g, output_type="latent").frames
            ok = bool(torch.isfinite(lat).all())
            torch.save(lat.float().cpu(), f"{LAT}/lat_{j['id']}.pt")
            peak = torch.cuda.max_memory_allocated() / 2**30
            log(f"[gpu{rank}] {j['id']} khu nhieu xong", int(time.time() - t), "giay, dinh bo nho",
                f"{peak:.1f} GiB", "" if ok else "LOI NaN")
        del pipe, tr
        import gc
        gc.collect()  # móc nạp khối tạo vòng tham chiếu: dọn hẳn để trả bộ nhớ GPU trước khi giải nén
        torch.cuda.empty_cache()
        log(f"[gpu{rank}] da tra transformer, GPU con dung {torch.cuda.memory_allocated() / 2**30:.1f} GiB")
        t = time.time()
        vdt = cfg.get("vae_dtype", "fp16" if nhanh else "fp32")
        vae = AutoencoderKLWan.from_pretrained(d, subfolder="vae", torch_dtype=torch.float32)
        vae32 = None
        if vdt == "fp16":
            vae = vae.to(torch.float16)
        vae = vae.to("cuda")
        vae.enable_tiling()
        vp = VideoProcessor(vae_scale_factor=16)
        zd = vae.config.z_dim
        mean = torch.tensor(vae.config.latents_mean).view(1, zd, 1, 1, 1).to("cuda")
        std = 1.0 / torch.tensor(vae.config.latents_std).view(1, zd, 1, 1, 1).to("cuda")
        for j in chunk:
            lat = torch.load(f"{LAT}/lat_{j['id']}.pt").to("cuda")
            with torch.no_grad():
                v = vae.decode((lat / std + mean).to(vae.dtype), return_dict=False)[0]
                if not bool(torch.isfinite(v).all()):
                    log(f"[gpu{rank}] {j['id']} giai nen {vdt} ra NaN/inf -> giai nen lai fp32")
                    del v
                    if vae32 is None:
                        del vae
                        torch.cuda.empty_cache()
                        vae32 = AutoencoderKLWan.from_pretrained(d, subfolder="vae", torch_dtype=torch.float32).to("cuda")
                        vae32.enable_tiling()
                        vae = vae32
                    v = vae32.decode(lat / std + mean, return_dict=False)[0]
            fr = vp.postprocess_video(v.float(), output_type="np")[0]
            try:  # chất lượng 9/10 (mặc định 5 cho video 0,3–1 Mb/giây, quá mờ khi phóng lên 1080p)
                export_to_video(fr, f"{OUT}/{j['id']}.mp4", fps=24, quality=9)
            except TypeError:
                export_to_video(fr, f"{OUT}/{j['id']}.mp4", fps=24)
            log(f"[gpu{rank}] {j['id']} -> mp4", int(time.time() - t), "giay")
            t = time.time()
        del vae
        torch.cuda.empty_cache()
    log(f"[gpu{rank}] xong het")


def main():
    os.makedirs(OUT, exist_ok=True)
    if sys.argv[1] == "worker":
        rank = int(sys.argv[2])
        try:
            worker(rank, int(sys.argv[3]), int(sys.argv[4]) if len(sys.argv) > 4 else None)
        except BaseException:
            log(f"[gpu{rank}] LOI:\n" + traceback.format_exc())
            sys.exit(1)
        return
    import torch
    cfg = load_cfg()
    log("GPU:", torch.cuda.device_count(), [torch.cuda.get_device_name(i) for i in range(torch.cuda.device_count())],
        "RAM con", ram_free_gib(), "GiB")
    d = download(cfg)
    log("che do", che_do(cfg), MODELS[che_do(cfg)])
    encode(d, cfg["jobs"], cfg)
    n = max(1, min(torch.cuda.device_count(), len(cfg["jobs"])))
    import threading, math
    K = so_k(cfg)
    codes = [0] * n

    def hang_gpu(r):
        so = len([j for i, j in enumerate(cfg["jobs"]) if i % n == r])
        for c in range(math.ceil(so / K)):
            env = dict(os.environ, CUDA_VISIBLE_DEVICES=str(r))
            rc = subprocess.call([sys.executable, __file__, "worker", str(r), str(n), str(c)], env=env)
            if rc:
                log(f"[gpu{r}] nhom {c} ma thoat {rc}")
                codes[r] = rc

    th = [threading.Thread(target=hang_gpu, args=(r,)) for r in range(n)]
    for x in th:
        x.start()
        time.sleep(5)
    for x in th:
        x.join()
    done = sorted(os.path.basename(x) for x in glob.glob(OUT + "/*.mp4"))
    want = [j["id"] + ".mp4" for j in cfg["jobs"]]
    missing = [w for w in want if w not in done]
    if any(codes) or missing:
        log("LOI: ma thoat", codes, "; thieu", len(missing), "/", len(want), "canh:", missing)
        sys.exit(1)
    log("tat ca xong:", done)


if __name__ == "__main__":
    main()
