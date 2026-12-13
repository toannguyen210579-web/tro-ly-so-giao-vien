# Wan 2.2 I2V-A14B tren Modal (H100), xuong phim 13/12/2026.
# Trong cua so dong lenh Colab:
#   modal run modal_a14b.py::tai                                   (tai mo hinh vao Volume, may CPU, mot lan)
#   modal run --detach modal_a14b.py::chay --jobs jobs_a14b.json --ngan-sach-giay 14400
#   modal volume ls wan22-out ; modal volume get wan22-out <tep> .
# Ngan sach: ham GPU tu dung, khong bat dau canh moi neu uoc vuot ngan-sach-giay (tinh tu luc bat may).
import json, os, time
import modal

app = modal.App("wan22-a14b")
vol = modal.Volume.from_name("wan22-model", create_if_missing=True)
out = modal.Volume.from_name("wan22-out", create_if_missing=True)
MID = "Wan-AI/Wan2.2-I2V-A14B-Diffusers"
image = (
    modal.Image.debian_slim(python_version="3.11")
    .apt_install("ffmpeg", "curl")
    .pip_install("torch==2.6.0", "torchvision==0.21.0", "diffusers>=0.35.0", "transformers>=4.49,<5",
                 "accelerate", "ftfy", "imageio", "imageio-ffmpeg", "huggingface_hub[hf_transfer]",
                 "sentencepiece", "safetensors", "numpy", "pillow", "requests")
    .env({"HF_HUB_ENABLE_HF_TRANSFER": "1"})
)


@app.function(image=image, volumes={"/model": vol}, timeout=5400, cpu=8, memory=16384)
def tai():
    from huggingface_hub import snapshot_download
    p = snapshot_download(MID, local_dir="/model/a14b", max_workers=16)
    vol.commit()
    tong = 0
    for r, _, fs in os.walk("/model/a14b"):
        for f in fs:
            tong += os.path.getsize(os.path.join(r, f))
    print("tai xong", p, round(tong / 1e9, 1), "GB")


def _log(s):
    line = time.strftime("%H:%M:%S ") + s
    print(line, flush=True)
    with open("/out/log_a14b.txt", "a") as f:
        f.write(line + "\n")


@app.function(image=image, gpu="H100", volumes={"/model": vol, "/out": out}, timeout=6 * 3600,
              memory=131072, cpu=8)
def chay_gpu(jobs_text: str, ngan_sach_giay: int):
    import io, requests, torch
    from PIL import Image
    from diffusers import WanImageToVideoPipeline
    from diffusers.utils import export_to_video
    t0 = time.time()
    cfg = json.loads(jobs_text)
    W, H = cfg.get("w", 1280), cfg.get("h", 720)
    nf, steps, fps = cfg.get("frames", 81), cfg.get("steps", 40), cfg.get("fps", 16)
    g1, g2 = cfg.get("guidance", 3.5), cfg.get("guidance_2", 3.5)
    _log(f"bat dau: {len(cfg['jobs'])} canh, {W}x{H}, {nf} khung, {steps} buoc, ngan sach {ngan_sach_giay}s")
    pipe = WanImageToVideoPipeline.from_pretrained("/model/a14b", torch_dtype=torch.bfloat16)
    pipe.enable_model_cpu_offload()
    _log(f"nap mo hinh xong sau {time.time()-t0:.0f}s")
    lam = 0
    t_canh = None
    for j in cfg["jobs"]:
        dich = f"/out/{j['id']}.mp4"
        if os.path.exists(dich):
            _log(f"bo qua {j['id']} (da co)")
            continue
        da = time.time() - t0
        uoc = (t_canh or 0) * 1.1
        if lam and da + uoc > ngan_sach_giay:
            _log(f"DUNG vi ngan sach: da {da:.0f}s, moi canh ~{t_canh:.0f}s")
            break
        try:
            ts = time.time()
            r = requests.get(j["image"], timeout=60)
            r.raise_for_status()
            img = Image.open(io.BytesIO(r.content)).convert("RGB").resize((W, H), Image.LANCZOS)
            g = torch.Generator("cuda").manual_seed(int(j.get("seed", 1)))
            fr = pipe(image=img, prompt=j["prompt"], negative_prompt=cfg.get("neg", ""), height=H, width=W,
                      num_frames=nf, guidance_scale=g1, guidance_scale_2=g2, num_inference_steps=steps,
                      generator=g).frames[0]
            export_to_video(fr, dich, fps=fps)
            out.commit()
            lam += 1
            t_canh = time.time() - ts
            _log(f"xong {j['id']} trong {t_canh:.0f}s (tong {time.time()-t0:.0f}s)")
        except Exception as e:
            _log(f"LOI {j['id']}: {e!r}")
            torch.cuda.empty_cache()
    _log(f"het: {lam} canh, {time.time()-t0:.0f}s")
    out.commit()


@app.local_entrypoint()
def chay(jobs: str = "jobs_a14b.json", ngan_sach_giay: int = 14400):
    chay_gpu.remote(open(jobs).read(), ngan_sach_giay)
