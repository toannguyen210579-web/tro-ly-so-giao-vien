# Anh khung dau bang Qwen-Image (Apache-2.0, khong khoa; FLUX.1-schnell nay bi khoa can token HF) tren Modal, xuong phim 13/12/2026.
# Trong Python (Colab) hoac CLI:  modal deploy modal_flux.py ; Function.from_name('flux-khung','ve').spawn(jobs_text)
# Ket qua: wan22-out/khung_<lo>.zip (moi canh 2 hat giong) + log_flux.txt
import json, os, time, io, zipfile
import modal

app = modal.App("flux-khung")
vol = modal.Volume.from_name("wan22-model", create_if_missing=True)
out = modal.Volume.from_name("wan22-out", create_if_missing=True)
image = (
    modal.Image.debian_slim(python_version="3.11")
    .pip_install("torch==2.6.0", "diffusers>=0.35.0", "transformers>=4.49,<5", "accelerate",
                 "sentencepiece", "safetensors", "protobuf", "huggingface_hub[hf_transfer]", "pillow")
    .env({"HF_HUB_ENABLE_HF_TRANSFER": "1"})
)


@app.function(image=image, gpu="H100", volumes={"/model": vol, "/out": out}, timeout=3600, memory=98304, cpu=4)
def ve(jobs_text: str):
    import torch
    from huggingface_hub import snapshot_download
    from diffusers import QwenImagePipeline
    t0 = time.time()
    cfg = json.loads(jobs_text)
    lo = cfg.get("lo", "lo")
    d = "/model/qwen_image"
    if not os.path.exists(d + "/model_index.json"):
        snapshot_download("Qwen/Qwen-Image", local_dir=d, max_workers=16)
        vol.commit()
    pipe = QwenImagePipeline.from_pretrained(d, torch_dtype=torch.bfloat16).to("cuda")
    W, H = cfg.get("w", 1664), cfg.get("h", 928)
    steps = cfg.get("steps", 30)
    buf = io.BytesIO()
    z = zipfile.ZipFile(buf, "w")
    log = []
    for j in cfg["jobs"]:
        for k, seed in enumerate(j.get("seeds", [11, 23])):
            try:
                g = torch.Generator("cuda").manual_seed(seed)
                im = pipe(prompt=j["prompt"], negative_prompt=cfg.get("neg", " "), height=H, width=W,
                          num_inference_steps=steps, true_cfg_scale=4.0, generator=g).images[0]
                im = im.resize((1280, 720))
                b = io.BytesIO(); im.save(b, "JPEG", quality=93)
                z.writestr(f"{j['id']}_s{k+1}.jpg", b.getvalue())
                log.append(f"xong {j['id']} s{k+1}")
            except Exception as e:
                log.append(f"LOI {j['id']}: {e!r}")
    z.close()
    open(f"/out/khung_{lo}.zip", "wb").write(buf.getvalue())
    open(f"/out/log_flux_{lo}.txt", "w").write("\n".join(log) + f"\ntong {time.time()-t0:.0f}s\n")
    out.commit()
    print("\n".join(log), time.time() - t0)
