# Doc loi phim tren Kaggle CPU cho app NTS Dung Phim (20/12/2026): tieng Viet bang VieNeu (Thien Minh, Ngoc Linh),
# tieng Anh bang Kokoro (am_michael, af_heart), roi ghep thanh giong day du kem moc canh, moc cau.
# App ghi /kaggle/working/viec_giong.json roi chay tep nay. Ra /kaggle/working/ket_qua/:
#   giong_full.wav (48 kHz), giong_nghe.m4a, canh_thoi_gian.json, cau_thoi_gian.json, do.txt (nghe do), log_giong.txt, cau_wav.zip
# Dinh dang viec: {"phim", "ngon_ngu": "vi"|"en", "cau": [{"id", "chuong", "canh", "giong", "goc", "text"?}],
#                  "ten_rieng": [[a, b], ...], "cham": 0.88, "nghi": [0.5, 0.8, 1.2], "nghe_do": true}
# "text" bo trong thi tu chuan hoa tu "goc" (so, nam, thang sang chu; ten rieng theo ten_rieng).
import json, os, re, shutil, subprocess, sys, tempfile, time, traceback

import numpy as np
import soundfile as sf

W = "/kaggle/working" if os.path.isdir("/kaggle/working") else os.getcwd()
RA = os.path.join(W, "ket_qua")
os.makedirs(RA, exist_ok=True)
LOG = os.path.join(RA, "log_giong.txt")


def ghi(*a):
    s = time.strftime("%H:%M:%S") + " " + " ".join(str(x) for x in a)
    print(s, flush=True)
    open(LOG, "a").write(s + "\n")


# ---------- so sang chu (giong Bac) ----------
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


THANG = {1: "một", 2: "hai", 3: "ba", 4: "tư", 5: "năm", 6: "sáu", 7: "bảy", 8: "tám", 9: "chín", 10: "mười",
         11: "mười một", 12: "mười hai"}


def chuan_hoa(s, ten_rieng=()):
    for a, b in ten_rieng:
        s = re.sub(r"(?<![\wÀ-ỹ])" + re.escape(a) + r"(?![\wÀ-ỹ])", b, s)
    s = re.sub(r"([Tt]háng) (\d{1,2})(?!\d)", lambda m: m.group(1) + " " + THANG.get(int(m.group(2)), m.group(2)), s)
    s = re.sub(r"thế kỷ (\d{1,2})(?!\d)", lambda m: "thế kỷ " + so(m.group(1)), s)
    s = re.sub(r"(\d+),(\d+)", lambda m: so(m.group(1)) + " phẩy " + " ".join(CS[int(c)] for c in m.group(2)), s)
    s = re.sub(r"(\d{1,3})(\.\d{3})+(?!\d)", lambda m: m.group(0).replace(".", ""), s)
    s = re.sub(r"\d+", lambda m: so(m.group(0)), s)
    return re.sub(r"\s+", " ", s).strip()


# ---------- may doc ----------
class DocViet:
    def __init__(self):
        from vieneu import Vieneu
        self.tts = Vieneu(backend="onnx")
        try:
            self.ds = self.tts.list_preset_voices()
        except Exception:
            self.ds = []
        ghi("VieNeu, giong co san:", self.ds)

    def ten_giong(self, ten):
        for v in self.ds or []:
            if isinstance(v, (list, tuple)):
                # ban moi tra (nhan hien thi, ma giong), vd ('⭐ Thiện Minh — Nam · Bắc · ...', 'Thiện Minh')
                if any(ten in str(x) for x in v):
                    return v[-1]
                continue
            s = v if isinstance(v, str) else json.dumps(v, ensure_ascii=False)
            if ten in s:
                if isinstance(v, str):
                    return v
                for k in ("id", "name", "voice"):
                    if k in v and ten in str(v[k]):
                        return v[k]
                return v.get("id") or v.get("name")
        return ten

    def doc(self, text, giong, f):
        au = self.tts.infer(text, voice=self.ten_giong(giong or "Thiện Minh"), temperature=0.8)
        self.tts.save(au, f)


class DocAnh:
    """Kokoro-82M v1.0: goi kokoro (misaki, giong may xuong dang dung); Kaggle Python moi qua ma goi tu choi thi dung kokoro-onnx."""
    ONNX = [("kokoro-v1.0.onnx", "https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0/kokoro-v1.0.onnx"),
            ("voices-v1.0.bin", "https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0/voices-v1.0.bin")]

    def __init__(self):
        try:
            from kokoro import KPipeline
            self.p = KPipeline(lang_code="a", repo_id="hexgrad/Kokoro-82M")
            self.k = None
            ghi("Kokoro (goi kokoro) san sang")
        except Exception:
            ghi("goi kokoro khong dung duoc, chuyen kokoro-onnx:", traceback.format_exc()[-300:])
            subprocess.run([sys.executable, "-m", "pip", "install", "-q", "kokoro-onnx"], check=True)
            import urllib.request
            for ten, url in self.ONNX:
                f = os.path.join(W, ten)
                if not os.path.exists(f):
                    urllib.request.urlretrieve(url, f)
            from kokoro_onnx import Kokoro
            self.k = Kokoro(os.path.join(W, self.ONNX[0][0]), os.path.join(W, self.ONNX[1][0]))
            self.p = None
            ghi("Kokoro (kokoro-onnx) san sang")

    def doc(self, text, giong, f):
        if self.k is not None:
            mau, sr = self.k.create(text, voice=giong or "am_michael", speed=1.0, lang="en-us")
            sf.write(f, np.asarray(mau, dtype=np.float32), sr)
            return
        phan = [np.asarray(a, dtype=np.float32) for _, _, a in self.p(text, voice=giong or "am_michael", speed=1.0)]
        if not phan:
            raise RuntimeError("Kokoro khong ra am thanh")
        sf.write(f, np.concatenate(phan), 24000)


def main():
    v = json.load(open(os.path.join(W, "viec_giong.json"), encoding="utf-8"))
    nn = v.get("ngon_ngu", "vi")
    ten_rieng = [tuple(x) for x in v.get("ten_rieng", [])]
    cau = v["cau"]
    for c in cau:
        if not c.get("text"):
            c["text"] = chuan_hoa(c["goc"], ten_rieng) if nn == "vi" else c["goc"]
    may = DocViet() if nn == "vi" else DocAnh()
    thu = os.path.join(W, "cau_wav")
    os.makedirs(thu, exist_ok=True)
    t0 = time.time()
    hong = []
    for i, c in enumerate(cau):
        f = os.path.join(thu, c["id"] + ".wav")
        if os.path.exists(f):
            continue
        for lan in range(3):
            try:
                may.doc(c["text"], c.get("giong"), f)
                if sf.info(f).duration < 0.3:
                    raise RuntimeError("am thanh qua ngan")
                break
            except Exception:
                ghi("LOI", c["id"], "lan", lan, traceback.format_exc()[-300:])
                if lan == 2:
                    hong.append(c["id"])
        if (i + 1) % 10 == 0:
            ghi(i + 1, "/", len(cau), "cau,", round(time.time() - t0), "giay")
    ghi("doc xong", len(cau) - len(hong), "/", len(cau), "cau, hong", hong)
    shutil.make_archive(os.path.join(RA, "cau_wav"), "zip", thu)
    ghep(v, cau, thu)
    if nn == "vi" and v.get("nghe_do", True):
        nghe_do(cau, thu)
    json.dump({"hong": hong, "so_cau": len(cau), "giay_chay": round(time.time() - t0)}, open(os.path.join(RA, "tom_tat.json"), "w"))
    ghi("HET")


# ---------- ghep (nhu ghep_vieneu.py cua xuong) ----------
SR = 48000


def ghep(v, cau, thu):
    cham = float(v.get("cham", 0.88 if v.get("ngon_ngu", "vi") == "vi" else 1.0))
    nghi_cau, nghi_canh, nghi_chuong = (v.get("nghi") or [0.5, 0.8, 1.2])[:3]
    tmp = tempfile.mkdtemp()

    def doc_cham(f):
        o = os.path.join(tmp, os.path.basename(f))
        loc = f"aresample={SR}" + (f",atempo={cham}" if abs(cham - 1) > 1e-3 else "") + \
            ",highpass=f=70,silenceremove=start_periods=1:start_threshold=-50dB,areverse," \
            "silenceremove=start_periods=1:start_threshold=-50dB,areverse,afade=t=in:d=0.01"
        subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", f, "-af", loc, "-ac", "1", o], check=True)
        y, _ = sf.read(o, dtype="float32")
        return y

    def lam_tieng(y):
        f1, f2 = os.path.join(tmp, "a.wav"), os.path.join(tmp, "b.wav")
        sf.write(f1, y, SR)
        subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", f1, "-af",
                        "acompressor=threshold=-20dB:ratio=2:attack=15:release=200:makeup=1.5,loudnorm=I=-16:TP=-1.5:LRA=9",
                        "-ar", str(SR), "-ac", "1", f2], check=True)
        z, _ = sf.read(f2, dtype="float32")
        if len(z) < len(y):
            z = np.pad(z, (0, len(y) - len(z)))
        return z[:len(y)]

    chuong = {}
    for c in cau:
        chuong.setdefault(c.get("chuong", 1), []).append(c)
    full, canh, cau_tg, t, thieu = [], {}, [], 0.0, []
    for ic in sorted(chuong):
        parts, tc, prev = [], 0.0, None
        for c in chuong[ic]:
            f = os.path.join(thu, c["id"] + ".wav")
            if not os.path.exists(f):
                thieu.append(c["id"])
                continue
            if prev is not None:
                g = nghi_canh if c.get("canh") != prev else nghi_cau
                parts.append(np.zeros(int(SR * g), np.float32))
                tc += g
            k = c.get("canh", 0)
            if k not in canh:
                canh[k] = {"canh": k, "chuong": ic, "giong": c.get("giong"), "t0": round(t + tc, 2)}
            y = doc_cham(f)
            cau_tg.append({"id": c["id"], "canh": k, "t0": round(t + tc, 2), "dur": round(len(y) / SR, 2), "goc": c.get("goc", "")})
            parts.append(y)
            tc += len(y) / SR
            prev = k
        if not parts:
            continue
        y = lam_tieng(np.concatenate(parts))
        full.append(y)
        t += len(y) / SR
        if ic != max(chuong):
            full.append(np.zeros(int(SR * nghi_chuong), np.float32))
            t += nghi_chuong
    ls = [canh[k] for k in sorted(canh)]
    if ls:
        ls[0]["t0"] = 0.0
        for i in range(len(ls) - 1):
            ls[i]["t1"] = ls[i + 1]["t0"]
        ls[-1]["t1"] = round(t, 2)
        for c in ls:
            c["dur"] = round(c["t1"] - c["t0"], 2)
    sf.write(os.path.join(RA, "giong_full.wav"), np.concatenate(full) if full else np.zeros(SR, np.float32), SR)
    json.dump(ls, open(os.path.join(RA, "canh_thoi_gian.json"), "w"), indent=1, ensure_ascii=False)
    json.dump(cau_tg, open(os.path.join(RA, "cau_thoi_gian.json"), "w"), indent=0, ensure_ascii=False)
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", os.path.join(RA, "giong_full.wav"), "-c:a", "aac", "-b:a", "128k",
                    os.path.join(RA, "giong_nghe.m4a")], check=True)
    ghi("ghep xong:", len(chuong), "chuong,", len(ls), "canh,", f"{int(t // 60)}:{int(t % 60):02d}", "thieu", len(thieu), thieu[:10])


def nghe_do(cau, thu):
    try:
        from transformers import pipeline
        # PhoWhisper nay bi khoa (gated) tren Hugging Face: dung Whisper small cua OpenAI (mo), nghe tieng Viet
        asr = pipeline("automatic-speech-recognition", model="openai/whisper-small", device=-1,
                       generate_kwargs={"language": "vietnamese", "task": "transcribe"})
        with open(os.path.join(RA, "do.txt"), "w") as g:
            for c in cau[:12]:
                f = os.path.join(thu, c["id"] + ".wav")
                if os.path.exists(f):
                    g.write(f"{c['id']}\nVIET: {c['text']}\nNGHE: {asr(f)['text']}\n\n")
        ghi("nghe do xong")
    except Exception:
        ghi("nghe do LOI", traceback.format_exc()[-300:])


if __name__ == "__main__":
    try:
        main()
    except Exception:
        ghi("HONG", traceback.format_exc()[-1500:])
        sys.exit(1)
