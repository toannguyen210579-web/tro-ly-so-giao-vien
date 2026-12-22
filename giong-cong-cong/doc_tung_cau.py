# Dây chuyền giọng (bước 2–3) cho NTS Dựng Phim: đọc TỪNG CÂU, soát, đọc lại câu hỏng, hậu kỳ, ghép.
# Dùng chung cho xưởng (Kaggle, Colab) và bản máy tính (Python nhúng trong app). 21/12/2026.
#
# Vào: tệp JSON {"giong": "Thiện Minh", "cau": [{"text": "...", "doc": "chữ đã chuẩn hóa (tùy chọn)", "hetDoan": false}, ...]}
# Ra : <ra>.wav (24 kHz mono, -16 LUFS), <ra>.json (mốc từng câu, số lần đọc lại, câu còn nghi hỏng)
#
# Soát hai tầng:
#   1) nhịp: số tiếng / giây ngoài khoảng 1,6–6,5 là hỏng (lặp "dân dân dân", nuốt chữ, lặng dài);
#   2) máy nghe (tùy chọn, --nghe): Whisper chép lại, sai chữ > 25% là hỏng.
# Hỏng thì đọc lại với nhiệt độ khác (0.8 → 0.6 → 0.95), tối đa 3 lần, giữ bản tốt nhất.
import argparse, json, math, os, re, sys, time, unicodedata

import numpy as np
import soundfile as sf

SR = 24000


def ghi(*a):
    print(time.strftime("%H:%M:%S"), *a, flush=True)


def dem_tieng(s):
    return len(re.findall(r"\w+", unicodedata.normalize("NFC", s)))


# ---------- máy đọc ----------
class VieNeu:
    def __init__(self, giong):
        from vieneu import Vieneu
        self.tts = Vieneu(backend="onnx")
        self._ds = []
        try:
            self._ds = list(self.tts.list_preset_voices())
        except Exception:
            pass
        self.giong = self.ma(giong)
        self.sr = getattr(self.tts, "sample_rate", None)

    def ma(self, ten):
        """Tên giọng (Thiện Minh, Ngọc Linh...) ra mã giọng có sẵn của VieNeu."""
        for v in self._ds:
            if isinstance(v, (list, tuple)) and any(ten in str(x) for x in v):
                return v[-1]
        return ten

    def doc(self, text, nhiet, giong=None):
        g = self.ma(giong) if giong else self.giong
        au = np.asarray(self.tts.infer(text, voice=g, temperature=nhiet), dtype=np.float32).reshape(-1)
        sr = self.sr or (48000 if len(au) > 0 else SR)
        return au, sr


def ve_sr(y, sr):
    if sr == SR:
        return y.astype(np.float32)
    n = int(round(len(y) * SR / sr))
    return np.interp(np.linspace(0, len(y) - 1, n), np.arange(len(y)), y).astype(np.float32)


# ---------- đo ----------
def nang_luong(y, khung):
    n = len(y) // khung
    if n == 0:
        return np.zeros(0)
    return np.sqrt(np.mean(y[: n * khung].reshape(n, khung) ** 2, axis=1) + 1e-12)


def cat_lang(y):
    k = SR // 100
    e = nang_luong(y, k)
    if not len(e) or e.max() < 1e-5:
        return y[:0]
    ng = max(e.max() * 0.03, 1e-4)
    i = np.where(e >= ng)[0]
    a, b = max(0, i[0] * k - int(0.03 * SR)), min(len(y), (i[-1] + 1) * k + int(0.03 * SR))
    return y[a:b]


def lang_giua_dai_nhat(y):
    k = SR // 50
    e = nang_luong(y, k)
    if not len(e):
        return 0.0
    co = e > max(e.max() * 0.03, 1e-4)
    dai = cur = 0
    for v in co:
        cur = 0 if v else cur + 1
        dai = max(dai, cur)
    return dai * k / SR


def lufs(y):
    """Độ to tích hợp gần đúng BS.1770 (lọc chữ K, cổng tuyệt đối và tương đối)."""
    def loc(x, b, a):
        out = np.zeros_like(x)
        x1 = x2 = y1 = y2 = 0.0
        for i, v in enumerate(x):
            r = b[0] * v + b[1] * x1 + b[2] * x2 - a[1] * y1 - a[2] * y2
            x2, x1, y2, y1 = x1, v, y1, r
            out[i] = r
        return out
    try:
        from scipy.signal import lfilter
        k = lfilter([1.53512485958697, -2.69169618940638, 1.19839281085285], [1, -1.69065929318241, 0.73248077421585], y)
        k = lfilter([1, -2, 1], [1, -1.99004745483398, 0.99007225036621], k)
    except Exception:
        k = loc(loc(y, [1.53512485958697, -2.69169618940638, 1.19839281085285], [1, -1.69065929318241, 0.73248077421585]),
                [1, -2, 1], [1, -1.99004745483398, 0.99007225036621])
    khoi, buoc = int(0.4 * SR), int(0.1 * SR)
    ms = np.array([np.mean(k[s:s + khoi] ** 2) for s in range(0, max(1, len(k) - khoi + 1), buoc)])
    l = -0.691 + 10 * np.log10(ms + 1e-12)
    m1 = ms[l > -70]
    if not len(m1):
        return -70.0
    l1 = -0.691 + 10 * np.log10(m1.mean())
    m2 = m1[(-0.691 + 10 * np.log10(m1 + 1e-12)) > l1 - 10]
    return float(-0.691 + 10 * np.log10(m2.mean() + 1e-12))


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



# ---------- máy nghe (tùy chọn) ----------
class MayNghe:
    def __init__(self, mau="openai/whisper-small"):
        from transformers import pipeline
        try:
            import torch
            tb = 0 if torch.cuda.is_available() else -1
        except Exception:
            tb = -1
        self.p = pipeline("automatic-speech-recognition", model=mau, device=tb,
                          generate_kwargs={"language": "vietnamese", "task": "transcribe"})

    def sai_chu(self, y, ref):
        import jiwer
        h = self.p({"raw": y, "sampling_rate": SR})["text"]
        r = chuan_so_sanh(ref)
        return (min(1.0, jiwer.cer(r, chuan_so_sanh(h))) if r else 0.0), h


# ---------- đọc một câu có soát ----------
NHIET = [0.8, 0.6, 0.95]
NGUONG_SAI = float(os.environ.get("NGUONG_SAI", "0.3"))  # máy nghe tự sai khoảng 5–15%, nên chỉ coi trên 30% là hỏng


def danh_gia(y, text, may_nghe):
    """Điểm càng thấp càng tốt; kèm lý do nếu hỏng."""
    giay = len(y) / SR
    t = dem_tieng(text)
    toc = t / max(giay, 0.05)
    ly_do = []
    if giay < 0.3:
        ly_do.append("trống")
    if t >= 3 and not (1.6 <= toc <= 6.5):
        ly_do.append(f"nhịp {toc:.1f} tiếng/giây")
    lang = lang_giua_dai_nhat(y)
    if lang > 1.2:
        ly_do.append(f"lặng giữa câu {lang:.1f} giây")
    cer, nghe = (None, None)
    if may_nghe is not None and giay >= 0.3:
        cer, nghe = may_nghe.sai_chu(y, text)
        if cer > NGUONG_SAI:
            ly_do.append(f"sai chữ {cer:.0%}")
    diem = len(ly_do) * 10 + (cer or 0) + abs(math.log(max(toc, 0.1) / 4.0))
    return diem, ly_do, cer, nghe


def doc_mot_cau(may, text, may_nghe, giong=None):
    tot = None
    for lan, nhiet in enumerate(NHIET):
        au, sr = may.doc(text, nhiet, giong)
        y = cat_lang(ve_sr(au, sr))
        diem, ly_do, cer, nghe = danh_gia(y, text, may_nghe)
        if tot is None or diem < tot["diem"]:
            tot = {"y": y, "diem": diem, "ly_do": ly_do, "cer": cer, "nghe": nghe, "lan": lan + 1}
        if not ly_do:
            break
    return tot


# ---------- ghép, hậu kỳ ----------
def ghep(cac, het_doan, lang_cau=0.45, lang_doan=0.9, muc=-16.0):
    do_to = [lufs(y) if len(y) > SR // 2 else -70 for y in cac]
    hop = sorted(v for v in do_to if v > -60)
    giua = hop[len(hop) // 2] if hop else -20.0
    phan, moc, t = [np.zeros(int(0.15 * SR), np.float32)], [], 0.15
    for i, y in enumerate(cac):
        if do_to[i] > -60:
            y = y * (10 ** (max(-6, min(6, giua - do_to[i])) / 20))
        moc.append((t, t + len(y) / SR))
        phan.append(y.astype(np.float32))
        t += len(y) / SR
        if i < len(cac) - 1:
            d = lang_doan if het_doan[i] else lang_cau
            phan.append(np.zeros(int(d * SR), np.float32))
            t += d
    phan.append(np.zeros(int(0.4 * SR), np.float32))
    ra = np.concatenate(phan)
    l = lufs(ra)
    if l > -69:
        ra = ra * min(8.0, 10 ** ((muc - l) / 20))
    tran = 0.89
    a = np.abs(ra)
    vuot = np.maximum(0, a - tran * 0.8)
    ra = np.where(a > tran * 0.8, np.sign(ra) * (tran * 0.8 + tran * 0.2 * vuot / (vuot + tran * 0.2)), ra)
    return ra.astype(np.float32), moc


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("vao")
    ap.add_argument("ra")
    ap.add_argument("--nghe", action="store_true", help="dùng máy nghe Whisper để soát (chậm hơn, chắc hơn)")
    a = ap.parse_args()
    viec = json.load(open(a.vao, encoding="utf-8"))
    cau = viec["cau"]
    may = VieNeu(viec.get("giong", "Thiện Minh"))
    may_nghe = MayNghe() if a.nghe else None
    ghi("đọc", len(cau), "câu, giọng", may.giong, "máy nghe" if may_nghe else "soát nhịp")
    kq, cac = [], []
    for i, c in enumerate(cau):
        text = c.get("doc") or c["text"]
        t0 = time.time()
        r = doc_mot_cau(may, text, may_nghe, c.get("giong"))  # phim hai giọng: mỗi câu có thể ghi giọng riêng
        cac.append(r["y"])
        kq.append({"text": c["text"], "lan_doc": r["lan"], "nghi_hong": r["ly_do"], "sai_chu": r["cer"], "giay_doc": round(time.time() - t0, 2)})
        print(f"TIEN_DO {i + 1}/{len(cau)}", flush=True)  # app máy tính đọc dòng này để hiện tiến độ
        if r["lan"] > 1 or r["ly_do"]:
            ghi(f"câu {i + 1}: đọc {r['lan']} lần", "; ".join(r["ly_do"]) or "đạt")
    y, moc = ghep(cac, [bool(c.get("hetDoan")) for c in cau])
    sf.write(a.ra + ".wav", y, SR, subtype="PCM_16")
    for k, (bd, kt) in zip(kq, moc):
        k["bd"], k["kt"] = round(bd, 3), round(kt, 3)
    json.dump({"giay": round(len(y) / SR, 3), "lufs": round(lufs(y), 1), "cau": kq}, open(a.ra + ".json", "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    con = [i + 1 for i, k in enumerate(kq) if k["nghi_hong"]]
    ghi("xong", a.ra + ".wav", f"{len(y) / SR:.1f} giây;", "câu còn nghi hỏng:", con or "không")


if __name__ == "__main__":
    main()
