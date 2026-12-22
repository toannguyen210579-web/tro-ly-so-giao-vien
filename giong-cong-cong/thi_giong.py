# Thi giong tieng Viet cho app NTS Dung Phim ban cong cong (21/12/2026).
# Chay tren Kaggle CPU (co Internet). Moi mo hinh doc 50 cau kho cua bo de, do toc do, khoang lang,
# may nghe (Whisper) cham ty le sai chu. Chi mo hinh duoc dung thuong mai: VieNeu (Apache-2.0), ZeroTTS (MIT),
# KorvaTTS (Apache-2.0), Piper vais1000 lam moc so sanh.
# Ra /kaggle/working/ket_qua/: bang_diem.json, bang_diem.csv, wav_<he>.zip, log_thi.txt
import csv, json, os, re, shutil, subprocess, sys, time, traceback, unicodedata, wave

import signal
import numpy as np
import soundfile as sf

W = "/kaggle/working" if os.path.isdir("/kaggle/working") else os.getcwd()
RA = os.path.join(W, "ket_qua")
os.makedirs(RA, exist_ok=True)
LOG = os.path.join(RA, "log_thi.txt")
SR_RA = 24000


def ghi(*a):
    s = time.strftime("%H:%M:%S") + " " + " ".join(str(x) for x in a)
    print(s, flush=True)
    open(LOG, "a").write(s + "\n")


def pip(*goi):
    subprocess.run([sys.executable, "-m", "pip", "install", "-q", *goi], check=False)


# ---------- so sang chu (de so tham chieu voi loi may nghe) ----------
CS = ["không", "một", "hai", "ba", "bốn", "năm", "sáu", "bảy", "tám", "chín"]


def hai_so(n, day_du=False):
    c, d = divmod(n, 10)
    if c == 0:
        return (("linh " if day_du else "") + CS[d]) if d else ""
    if c == 1:
        return ("mười " + {0: "", 5: "lăm"}.get(d, CS[d])).strip()
    return (CS[c] + " mươi " + {0: "", 1: "mốt", 4: "tư", 5: "lăm"}.get(d, CS[d])).strip()


def ba_so(n, day_du=False):
    t, r = divmod(n, 100)
    if t == 0 and not day_du:
        return hai_so(r)
    s = CS[t] + " trăm"
    if r:
        s += " " + hai_so(r, True)
    return s


def so(n):
    n = int(n)
    if n == 0:
        return "không"
    nhom = []
    while n:
        n, r = divmod(n, 1000)
        nhom.append(r)
    ten = ["", " nghìn", " triệu", " tỷ"]
    ra = []
    for i in range(len(nhom) - 1, -1, -1):
        if nhom[i]:
            ra.append(ba_so(nhom[i], i != len(nhom) - 1) + ten[i])
    return " ".join(ra)


def chu_so(s):
    s = re.sub(r"(\d+),(\d+)", lambda m: so(m.group(1)) + " phẩy " + so(m.group(2)), s)
    s = re.sub(r"(\d{1,3})(\.\d{3})+(?!\d)", lambda m: m.group(0).replace(".", ""), s)
    return re.sub(r"\d+", lambda m: so(m.group(0)), s)


def chuan_so_sanh(s):
    """Chu thuong, so thanh chu, bo dau cau: de so loi doc voi loi may nghe."""
    s = unicodedata.normalize("NFC", s.lower())
    s = s.replace("%", " phần trăm ").replace("°c", " độ c ").replace("km/h", " ki lô mét giờ ")
    s = chu_so(s)
    s = re.sub(r"[^\w\s]", " ", s)
    return re.sub(r"\s+", " ", s).strip()


def cer(ref, hyp):
    import jiwer
    return float(jiwer.cer(ref, hyp)) if ref else 0.0


def wer(ref, hyp):
    import jiwer
    return float(jiwer.wer(ref, hyp)) if ref else 0.0


# ---------- cac he doc ----------
class HeVieNeu:
    ten = "vieneu"

    def __init__(self):
        pip("vieneu")
        from vieneu import Vieneu
        self.tts = Vieneu(backend="onnx")
        try:
            ds = self.tts.list_preset_voices()
        except Exception:
            ds = []
        self.giong = []
        for muon in os.environ.get("THI_GIONG_VN", "Thiện Minh,Ngọc Linh").split(","):
            ma = muon
            for v in ds or []:
                if isinstance(v, (list, tuple)) and any(muon in str(x) for x in v):
                    ma = v[-1]
            self.giong.append(ma)
        ghi("VieNeu giong:", self.giong)

    def doc(self, text, giong, f):
        au = self.tts.infer(text, voice=giong, temperature=0.8)
        self.tts.save(au, f)


class HeZero:
    ten = "zerotts"

    def __init__(self):
        pip("zerotts")
        from zerotts import ZeroTTS
        self.tts = ZeroTTS.from_pretrained("zeroweight-ai/ZeroTTS")
        ds = []
        for ham in ("list_voices", "voices", "available_voices"):
            try:
                x = getattr(self.tts, ham)
                ds = list(x() if callable(x) else x)
                break
            except Exception:
                continue
        ghi("ZeroTTS giong co san:", ds[:30])
        # CPU Colab rat cham (khoang 30 giay moi cau): mac dinh chi thi mot giong
        self.giong = ["maichi"] + ([g for g in ds if g != "maichi"][:1] if os.environ.get("THI_ZERO_2") else [])

    def doc(self, text, giong, f):
        au = self.tts.synthesize(text, voice=giong)
        self.tts.save_audio(au, f)


class HeKorva:
    ten = "korvatts"

    def __init__(self):
        pip("korvatts")
        from korvatts import TTS
        self.tts = TTS()
        try:
            ds = list(self.tts.list_voices())
        except Exception:
            ds = []
        ghi("KorvaTTS giong co san:", ds)
        ds = [str(g) for g in ds]
        nam = [g for g in ds if g != "khanh_vy"]
        self.giong = ["khanh_vy"] + nam[:1]

    def doc(self, text, giong, f):
        wav, _ = self.tts.synthesize(text, voice=giong, lang="vi", total_steps=32, speed=1.05)
        self.tts.save_audio(wav, f)


class HePiper:
    ten = "piper"

    def __init__(self):
        pip("piper-tts", "huggingface_hub")
        from huggingface_hub import hf_hub_download
        goc = "vi/vi_VN/vais1000/medium/vi_VN-vais1000-medium.onnx"
        onnx = hf_hub_download("rhasspy/piper-voices", goc)
        hf_hub_download("rhasspy/piper-voices", goc + ".json")
        from piper import PiperVoice
        self.v = PiperVoice.load(onnx)
        self.giong = ["vais1000"]

    def doc(self, text, giong, f):
        with wave.open(f, "wb") as w:
            if hasattr(self.v, "synthesize_wav"):
                self.v.synthesize_wav(text, w)
            else:
                w.setnchannels(1)
                w.setsampwidth(2)
                w.setframerate(self.v.config.sample_rate)
                self.v.synthesize(text, w)


# ---------- do am thanh ----------
def do_am(f):
    y, sr = sf.read(f, dtype="float32", always_2d=True)
    y = y.mean(1)
    if sr != SR_RA:
        n = int(len(y) * SR_RA / sr)
        y = np.interp(np.linspace(0, len(y) - 1, n), np.arange(len(y)), y).astype(np.float32)
        sr = SR_RA
    sf.write(f, y, sr, subtype="PCM_16")
    khung = int(0.02 * sr)
    if len(y) < khung:
        return {"giay": len(y) / sr, "lang_dau": 0, "lang_cuoi": 0, "lang_dai": 0, "lang_giua_max": 0}
    e = np.sqrt(np.mean(y[: len(y) // khung * khung].reshape(-1, khung) ** 2, axis=1) + 1e-12)
    db = 20 * np.log10(e)
    nguong = max(-50.0, db.max() - 40)
    co = db > nguong
    idx = np.where(co)[0]
    dau = idx[0] * 0.02 if len(idx) else 0
    cuoi = (len(co) - 1 - idx[-1]) * 0.02 if len(idx) else 0
    # khoang lang giua cau dai nhat va so khoang lang qua 0,8 giay
    lang, cur = [], 0
    for v in co[idx[0]: idx[-1] + 1] if len(idx) else []:
        if not v:
            cur += 1
        elif cur:
            lang.append(cur * 0.02)
            cur = 0
    return {
        "giay": round(len(y) / sr, 3),
        "lang_dau": round(dau, 2),
        "lang_cuoi": round(cuoi, 2),
        "lang_dai": sum(1 for x in lang if x > 0.8),
        "lang_giua_max": round(max(lang) if lang else 0, 2),
        "dinh": round(float(np.abs(y).max()), 3),
    }


def so_tieng(s):
    return len(re.findall(r"\w+", chuan_so_sanh(s)))


def main():
    vg = os.path.join(W, "viec_giong.json")
    if os.path.exists(vg) and "bo_de" in json.load(open(vg, encoding="utf-8")):
        de = json.load(open(vg, encoding="utf-8"))["bo_de"]["cau"]
    else:
        de = json.load(open(os.path.join(W, "bo_de.json"), encoding="utf-8"))["cau"]
    chi = os.environ.get("THI_HE", "vieneu,zerotts,korvatts,piper").split(",")
    lop = {"vieneu": HeVieNeu, "zerotts": HeZero, "korvatts": HeKorva, "piper": HePiper}
    cu = os.path.join(RA, "bang_diem.json")
    ket = json.load(open(cu, encoding="utf-8")) if os.path.exists(cu) else []
    da_xong = {k["he"] for k in ket}
    chi = [x for x in chi if x not in da_xong]
    ghi("da co", sorted(da_xong), "con chay", chi)
    for ten in chi:
        t0 = time.time()
        try:
            he = lop[ten]()
        except Exception:
            ghi("KHONG NAP DUOC", ten, traceback.format_exc()[-800:])
            continue
        ghi("nap", ten, round(time.time() - t0, 1), "giay")
        for g in he.giong:
            thu = os.path.join(W, "wav", f"{ten}__{g}".replace(" ", "_"))
            os.makedirs(thu, exist_ok=True)
            qua_han = 0
            for c in de:
                if qua_han >= 3:
                    ghi("BO", ten, g, "qua cham (3 cau qua han)")
                    break
                f = os.path.join(thu, c["id"] + ".wav")
                t1 = time.time()
                signal.signal(signal.SIGALRM, lambda *_: (_ for _ in ()).throw(TimeoutError("qua han")))
                signal.alarm(int(os.environ.get("THI_HAN", "90")))
                try:
                    he.doc(c.get("doc") or c["text"], g, f)  # chu da chuan hoa nhu app se gui
                    tg = time.time() - t1
                    d = do_am(f)
                    signal.alarm(0)
                    ket.append({"he": ten, "giong": g, "id": c["id"], "nhom": c["nhom"], "text": c["text"],
                                "giay_doc": round(tg, 2), **d,
                                "rtf": round(tg / max(d["giay"], 0.1), 3),
                                "tieng_phut": round(so_tieng(c["text"]) / max(d["giay"] - d["lang_dau"] - d["lang_cuoi"], 0.3) * 60, 1)})
                except TimeoutError:
                    qua_han += 1
                    ghi("QUA HAN", ten, g, c["id"])
                    ket.append({"he": ten, "giong": g, "id": c["id"], "nhom": c["nhom"], "text": c["text"], "loi": True, "qua_han": True})
                    continue
                except Exception:
                    ghi("LOI doc", ten, g, c["id"], traceback.format_exc()[-300:])
                    signal.alarm(0)
                    ket.append({"he": ten, "giong": g, "id": c["id"], "nhom": c["nhom"], "text": c["text"], "loi": True})
            signal.alarm(0)
            ghi("xong", ten, g, round(time.time() - t0), "giay")
            json.dump(ket, open(os.path.join(RA, "bang_diem.json"), "w", encoding="utf-8"), ensure_ascii=False)
        del he

    # may nghe cham chu
    try:
        pip("jiwer", "transformers", "accelerate")
        from transformers import pipeline
        try:
            import torch
            thiet_bi = 0 if torch.cuda.is_available() else -1
        except Exception:
            thiet_bi = -1
        asr = pipeline("automatic-speech-recognition", model=os.environ.get("THI_ASR", "openai/whisper-small"), device=thiet_bi,
                       generate_kwargs={"language": "vietnamese", "task": "transcribe"})
        t0 = time.time()
        for i, k in enumerate(ket):
            if k.get("loi") or "nghe" in k:
                continue
            f = os.path.join(W, "wav", f"{k['he']}__{k['giong']}".replace(" ", "_"), k["id"] + ".wav")
            nghe = asr(f)["text"]
            k["nghe"] = nghe
            r, h = chuan_so_sanh(k["text"]), chuan_so_sanh(nghe)
            k["cer"] = round(cer(r, h), 3)
            k["wer"] = round(wer(r, h), 3)
            if (i + 1) % 25 == 0:
                ghi("nghe", i + 1, "/", len(ket), round(time.time() - t0), "giay")
                json.dump(ket, open(os.path.join(RA, "bang_diem.json"), "w", encoding="utf-8"), ensure_ascii=False)
    except Exception:
        ghi("may nghe LOI", traceback.format_exc()[-800:])

    json.dump(ket, open(os.path.join(RA, "bang_diem.json"), "w", encoding="utf-8"), ensure_ascii=False)
    with open(os.path.join(RA, "bang_diem.csv"), "w", newline="", encoding="utf-8") as g:
        cot = ["he", "giong", "id", "nhom", "giay", "giay_doc", "rtf", "tieng_phut", "lang_dau", "lang_cuoi", "lang_dai", "lang_giua_max", "dinh", "cer", "wer", "text", "nghe", "loi"]
        w = csv.DictWriter(g, fieldnames=cot, extrasaction="ignore")
        w.writeheader()
        for k in ket:
            w.writerow(k)
    # tom tat theo he, giong
    tom = {}
    for k in ket:
        key = f"{k['he']}/{k['giong']}"
        t = tom.setdefault(key, {"cau": 0, "loi": 0, "cer": [], "rtf": [], "tieng_phut": [], "lang_dai": 0})
        t["cau"] += 1
        if k.get("loi"):
            t["loi"] += 1
            continue
        for x in ("cer", "rtf", "tieng_phut"):
            if x in k:
                t[x].append(k[x])
        t["lang_dai"] += k.get("lang_dai", 0)
    for key, t in tom.items():
        for x in ("cer", "rtf", "tieng_phut"):
            t[x] = round(float(np.mean(t[x])), 3) if t[x] else None
        ghi("TOM TAT", key, t)
    json.dump(tom, open(os.path.join(RA, "tom_tat.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    shutil.make_archive(os.path.join(RA, "wav_thi"), "zip", os.path.join(W, "wav"))
    ghi("HET")


if __name__ == "__main__":
    try:
        main()
    except Exception:
        ghi("HONG", traceback.format_exc()[-1500:])
        sys.exit(1)
