# Wan 2.2 I2V A14B trên máy GPU của Modal, gọi từ app NTS Dựng Phim (trạm Modal).
# Đọc /w/jobs.json, ảnh ở /w/anh/<id>.<đuôi>, ghi /w/out/<id>.mp4. In từng dòng cho app đọc:
#   NAP_XONG <giây> | BAT_DAU <id> | XONG <id> <giây> | LOI <id> <lý do> | DUNG_NGAN_SACH | HET <số cảnh>
# Chế độ "nhanh": nạp LoRA Lightx2v (cách của Space zerogpu-aoti/wan2-2-fp8da-aoti-faster), 6 bước, guidance 1.
# Chế độ "day-du": 40 bước, guidance 3.5 (như modal_a14b.py của xưởng ngày 13/12/2026).
import gc, json, os, sys, time, traceback

import torch
from PIL import Image
from diffusers import WanImageToVideoPipeline
from diffusers.utils import export_to_video

LORA = "/model/lora/Lightx2v/lightx2v_I2V_14B_480p_cfg_step_distill_rank128_bf16.safetensors"


def p(*a):
    print(*a, flush=True)


def vua_khung(img, w, h):
    # cắt giữa cho đúng tỉ lệ rồi thu về đúng cỡ (cỡ chia hết 16)
    W, H = img.size
    r = w / h
    if W / H > r:
        nw = round(H * r)
        img = img.crop(((W - nw) // 2, 0, (W - nw) // 2 + nw, H))
    else:
        nh = round(W / r)
        img = img.crop((0, (H - nh) // 2, W, (H - nh) // 2 + nh))
    return img.resize((w, h), Image.LANCZOS)


def main():
    t0 = time.time()
    cfg = json.load(open("/w/jobs.json"))
    ngan_sach = float(cfg.get("ngan_sach_giay", 10800))
    pipe = WanImageToVideoPipeline.from_pretrained("/model/a14b", torch_dtype=torch.bfloat16)
    co_lora = False
    if any(j.get("che_do", cfg.get("che_do", "nhanh")) == "nhanh" for j in cfg["jobs"]):
        try:
            pipe.load_lora_weights(os.path.dirname(LORA), weight_name=os.path.basename(LORA), adapter_name="lx")
            pipe.load_lora_weights(os.path.dirname(LORA), weight_name=os.path.basename(LORA), adapter_name="lx2",
                                   load_into_transformer_2=True)
            pipe.set_adapters(["lx", "lx2"], adapter_weights=[1.0, 1.0])
            pipe.fuse_lora(adapter_names=["lx"], lora_scale=3.0, components=["transformer"])
            pipe.fuse_lora(adapter_names=["lx2"], lora_scale=1.0, components=["transformer_2"])
            pipe.unload_lora_weights()
            co_lora = True
        except Exception as e:
            p("CANH_BAO khong nap duoc LoRA, chay day du:", repr(e)[:300])
    # hai khối 14B + bộ mã hóa chữ không vừa trọn 80 GB khi làm 720p: để app tự đưa từng khối lên GPU (như xưởng 13/12)
    pipe.enable_model_cpu_offload()
    p("NAP_XONG", round(time.time() - t0))
    os.makedirs("/w/out", exist_ok=True)
    lam, t_canh = 0, None
    for j in cfg["jobs"]:
        jid = j["id"]
        da = time.time() - t0
        if lam and t_canh and da + t_canh * 1.15 > ngan_sach:
            p("DUNG_NGAN_SACH", round(da))
            break
        cd = j.get("che_do", cfg.get("che_do", "nhanh"))
        nhanh = cd == "nhanh" and co_lora
        w = int(j.get("w", cfg.get("w", 1280)))
        h = int(j.get("h", cfg.get("h", 720)))
        w, h = w - w % 16, h - h % 16
        fps = int(j.get("fps", cfg.get("fps", 16)))
        frames = int(j.get("frames", cfg.get("frames", 81)))
        frames = max(17, frames - (frames - 1) % 4)
        steps = int(j.get("steps", cfg.get("steps", 6 if nhanh else 40)))
        g1 = float(j.get("guidance", cfg.get("guidance", 1.0 if nhanh else 3.5)))
        g2 = float(j.get("guidance_2", cfg.get("guidance_2", 1.0 if nhanh else 3.5)))
        try:
            ts = time.time()
            p("BAT_DAU", jid, f"{w}x{h} {frames} khung {steps} buoc {'nhanh' if nhanh else 'day-du'}")
            img = vua_khung(Image.open(j["anh"]).convert("RGB"), w, h)
            g = torch.Generator("cuda").manual_seed(int(j.get("seed", 1)))
            fr = pipe(image=img, prompt=j["prompt"], negative_prompt=j.get("neg", cfg.get("neg", "")), height=h, width=w,
                      num_frames=frames, guidance_scale=g1, guidance_scale_2=g2, num_inference_steps=steps,
                      generator=g).frames[0]
            export_to_video(fr, f"/w/out/{jid}.mp4", fps=fps)
            del fr
            lam += 1
            t_canh = time.time() - ts
            p("XONG", jid, round(t_canh))
        except Exception as e:
            p("LOI", jid, repr(e)[:400].replace("\n", " "))
            traceback.print_exc()
            gc.collect()
            torch.cuda.empty_cache()
    p("HET", lam, round(time.time() - t0))


if __name__ == "__main__":
    main()
