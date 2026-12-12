# Doc phim bang VieNeu-TTS v3 Turbo tren Kaggle CPU (so notebook31b91dfa4e).
# Dung: python doc_vieneu.py  (tim /kaggle/input/**/doc_*.json; thu tu: inca truoc, caphe sau)
# Ra: /kaggle/working/giong_<phim>/<id>.wav (48 kHz), dur_<phim>.json, dò_<phim>.txt (PhoWhisper 12 cau dau), zip moi phim.
import glob, json, os, sys, time, traceback, shutil
import numpy as np
import soundfile as sf

W = "/kaggle/working"
LOG = f"{W}/log_giong.txt"


def ghi(*a):
    s = time.strftime("%H:%M:%S") + " " + " ".join(str(x) for x in a)
    print(s, flush=True)
    open(LOG, "a").write(s + "\n")


from vieneu import Vieneu
tts = Vieneu(backend="onnx")
try:
    ds = tts.list_preset_voices()
    ghi("giong co san:", ds)
except Exception as e:
    ds = []
    ghi("khong liet ke duoc giong:", e)


def ten_giong(ten):
    # khop ten giong ("Thien Minh") voi danh sach preset (co the la chuoi hoac dict)
    for v in ds or []:
        s = v if isinstance(v, str) else json.dumps(v, ensure_ascii=False)
        if ten in s:
            if isinstance(v, str):
                return v
            for k in ("id", "name", "voice", "ten"):
                if isinstance(v, dict) and k in v and ten in str(v[k]):
                    return v[k]
            if isinstance(v, dict):
                return v.get("id") or v.get("name")
    return ten


def doc(text, giong, f):
    au = tts.infer(text, voice=ten_giong(giong), temperature=0.8)
    tts.save(au, f)
    return sf.info(f).duration


SR = getattr(tts, "sample_rate", None) or getattr(tts, "sr", None) or 48000
ghi("sample rate", SR)

viec = sorted((glob.glob("/kaggle/input/**/doc_*.json", recursive=True) + glob.glob("/kaggle/working/viec/doc_*.json")), key=lambda p: (0 if "inca" in p else 1, p))
ghi("tep viec:", viec)
for p in viec:
    d = json.load(open(p))
    phim = d["phim"]
    out = f"{W}/giong_{phim}"
    os.makedirs(out, exist_ok=True)
    durs = {}
    t0 = time.time()
    for i, c in enumerate(d["cau"]):
        f = f"{out}/{c['id']}.wav"
        if os.path.exists(f):
            durs[c["id"]] = sf.info(f).duration
            continue
        for lan in range(3):
            try:
                du = doc(c["text"], c["giong"], f)
                if du < 0.3:
                    raise RuntimeError("am thanh qua ngan")
                durs[c["id"]] = du
                break
            except Exception:
                ghi("LOI", c["id"], "lan", lan, traceback.format_exc()[-400:])
        if (i + 1) % 10 == 0:
            ghi(phim, i + 1, "/", len(d["cau"]), "cau,", round(time.time() - t0), "giay")
        if i + 1 == 12:
            json.dump(durs, open(f"{W}/dur_{phim}.json", "w"), indent=0)
    json.dump(durs, open(f"{W}/dur_{phim}.json", "w"), indent=0)
    ghi(phim, "XONG", len(durs), "/", len(d["cau"]), "cau,", round(sum(durs.values())), "giay am thanh,",
        round(time.time() - t0), "giay chay")
    shutil.make_archive(f"{W}/giong_{phim}", "zip", out)

# Nghe do 12 cau dau moi phim bang PhoWhisper-small (goi y, may nghe cung co the nham)
try:
    from transformers import pipeline
    asr = pipeline("automatic-speech-recognition", model="vinai/PhoWhisper-small", device=-1)
    for p in viec:
        d = json.load(open(p))
        phim = d["phim"]
        with open(f"{W}/do_{phim}.txt", "w") as g:
            for c in d["cau"][:12] + [x for x in d["cau"] if any(k in x["goc"] for k in
                                                                   ("Atahualpa", "Cajamarca", "Pizarro", "Kaldi", "Mocha", "Clieu"))][:6]:
                f = f"{W}/giong_{phim}/{c['id']}.wav"
                if not os.path.exists(f):
                    continue
                r = asr(f)["text"]
                g.write(f"{c['id']}\nVIET: {c['text']}\nNGHE: {r}\n\n")
        ghi("nghe do xong", phim)
except Exception:
    ghi("nghe do LOI", traceback.format_exc()[-400:])
ghi("HET")
