# Chuẩn bị mô hình trong Volume wan22-model (máy CPU rẻ của Modal, chạy trước máy GPU).
# Đủ rồi thì thôi; thiếu thì tải tiếp (hf_transfer), rồi sync để Volume lưu lại.
import json, os, subprocess, sys, time

MID = "Wan-AI/Wan2.2-I2V-A14B-Diffusers"
GOC = "/model/a14b"
LORA_REPO = "Kijai/WanVideo_comfy"
LORA_TEP = "Lightx2v/lightx2v_I2V_14B_480p_cfg_step_distill_rank128_bf16.safetensors"
LORA_GOC = "/model/lora"


def du_mo_hinh():
    if not os.path.isfile(os.path.join(GOC, "model_index.json")):
        return False
    for sub in ("transformer", "transformer_2", "text_encoder", "vae"):
        d = os.path.join(GOC, sub)
        if not os.path.isdir(d):
            return False
        idx = [f for f in os.listdir(d) if f.endswith(".index.json")]
        for i in idx:
            m = json.load(open(os.path.join(d, i)))
            for f in set(m.get("weight_map", {}).values()):
                if not os.path.isfile(os.path.join(d, f)):
                    return False
        if not idx and not any(f.endswith(".safetensors") for f in os.listdir(d)):
            return False
    return True


def main():
    can_lora = "--lora" in sys.argv
    t0 = time.time()
    doi = False
    if du_mo_hinh():
        print("MO_HINH_DU", flush=True)
    else:
        print("TAI_MO_HINH bat dau", flush=True)
        from huggingface_hub import snapshot_download
        snapshot_download(MID, local_dir=GOC, max_workers=16)
        doi = True
        print("TAI_MO_HINH xong", round(time.time() - t0), "s", flush=True)
    if can_lora:
        if os.path.isfile(os.path.join(LORA_GOC, LORA_TEP)):
            print("LORA_DU", flush=True)
        else:
            try:
                from huggingface_hub import hf_hub_download
                hf_hub_download(LORA_REPO, LORA_TEP, local_dir=LORA_GOC)
                doi = True
                print("TAI_LORA xong", flush=True)
            except Exception as e:  # không có LoRA thì máy GPU tự chạy chế độ đầy đủ
                print("LORA_LOI", repr(e)[:300], flush=True)
    if doi:
        subprocess.run(["sync", "/model"], check=False)
        print("DA_SYNC", flush=True)
    print("CHUAN_BI_XONG", round(time.time() - t0), flush=True)


if __name__ == "__main__":
    main()
