#!/usr/bin/env python3
# Chạy một lô cảnh phụ Wan 2.2 5B trên Kaggle T4 x2, tự thử bộ nhớ trước (8/12/2026).
# Dùng trong sổ Kaggle:  python /kaggle/working/chay_lo.py thd
#   1. Tải wan_run.py mới nhất từ nhánh canh-ai-kaggle (không cần tải lại bộ dữ liệu).
#   2. Thử 1 cảnh đúng cỡ thật với 4 bước: 1280x704x121 khung; hết bộ nhớ thì 81 khung; rồi 832x480.
#   3. Từ thời gian thử, ước phút mỗi cảnh; quá 90 phút thì hạ còn 20 bước.
#   4. Xóa video thử, chạy cả lô bằng cấu hình đạt; tiến trình bị giết (thiếu RAM) thì chạy nốt bằng 1 GPU.
#   Kết quả: /kaggle/working/out/*.mp4, nhật ký log.txt, tóm tắt ket_qua_lo.txt.
import glob, json, os, re, shutil, subprocess, sys, time, urllib.request

W = "/kaggle/working"
RAW = "https://raw.githubusercontent.com/toannguyen210579-web/tro-ly-so-giao-vien/canh-ai-kaggle/kaggle-gpu"
PHIM = sys.argv[1] if len(sys.argv) > 1 else "thd"
LOG = f"{W}/log.txt"
KQ = f"{W}/ket_qua_lo.txt"


def ghi(*a):
    s = time.strftime("%H:%M:%S") + " [lo] " + " ".join(str(x) for x in a)
    print(s, flush=True)
    for p in (LOG, KQ):
        with open(p, "a") as f:
            f.write(s + "\n")


def tim_jobs():
    p = f"{W}/jobs_{PHIM}.json"
    if not os.path.exists(p):
        c = glob.glob(f"/kaggle/input/**/jobs_{PHIM}.json", recursive=True)
        if not c:
            ghi("LOI: khong thay jobs_" + PHIM + ".json")
            sys.exit(1)
        shutil.copy(c[0], p)
    return p


def chay(jobs_path, them=None):
    env = dict(os.environ, WAN_JOBS=jobs_path)
    env.update(them or {})
    return subprocess.call([sys.executable, f"{W}/wan_run.py", "all"], env=env)


def giay_trong_log(pat, tu_dong):
    lines = open(LOG).read().splitlines()[tu_dong:]
    for ln in lines:
        m = re.search(pat, ln)
        if m:
            return int(m.group(1))
    return None


def main():
    urllib.request.urlretrieve(f"{RAW}/wan_run.py", f"{W}/wan_run.py")
    if "enable_group_offload" not in open(f"{W}/wan_run.py").read():
        ghi("LOI: wan_run.py tai ve khong phai ban moi")
        sys.exit(1)
    open(LOG, "a").close()
    src = tim_jobs()
    cfg = json.load(open(src))
    first = cfg["jobs"][0]["id"]
    ghi("lo", PHIM, len(cfg["jobs"]), "canh; thu bo nho voi", first)
    thu = [("1280x704x121", {}), ("1280x704x81", {"frames": 81}), ("832x480x121", {"h": 480, "w": 832, "frames": 121})]
    chon = None
    for ten, sua in thu:
        c = dict(cfg)
        c.update(sua)
        p = f"{W}/jobs_{PHIM}_chay.json"
        json.dump(c, open(p, "w"), ensure_ascii=False)
        dong = len(open(LOG).read().splitlines())
        t = time.time()
        rc = chay(p, {"WAN_ONLY": first, "WAN_STEPS": "4"})
        kn = giay_trong_log(rf"{re.escape(first)} khu nhieu xong (\d+) giay", dong)
        gn = giay_trong_log(rf"{re.escape(first)} -> mp4 (\d+) giay", dong)
        ghi("thu", ten, "ma thoat", rc, "khu nhieu 4 buoc", kn, "giay, giai nen", gn, "giay, tong", int(time.time() - t), "giay")
        if rc == 0 and kn:
            chon = (ten, c, p, kn, gn or 0)
            break
    if not chon:
        ghi("LOI: ca 3 co khung deu khong chay duoc")
        sys.exit(1)
    ten, c, p, kn, gn = chon
    buoc = int(c.get("steps", 40))
    uoc = kn / 4 * buoc + gn
    if uoc > 90 * 60 and buoc > 20:
        c["steps"] = 20
        json.dump(c, open(p, "w"), ensure_ascii=False)
        ghi(f"uoc {uoc / 60:.0f} phut/canh voi {buoc} buoc > 90 phut -> ha con 20 buoc")
        uoc = kn / 4 * 20 + gn
    ghi(f"CHON {ten}, {c.get('steps')} buoc, uoc {uoc / 60:.0f} phut/canh moi GPU")
    for f in glob.glob(f"{W}/out/*.mp4") + glob.glob(f"{W}/lat/lat_*.pt"):
        os.remove(f)
    t = time.time()
    rc = chay(p)
    if rc != 0:
        con = [j["id"] for j in c["jobs"] if not os.path.exists(f"{W}/out/{j['id']}.mp4")]
        ghi("lo chinh ma thoat", rc, "; con thieu", len(con), "canh -> chay not bang 1 GPU")
        if con:
            rc = chay(p, {"CUDA_VISIBLE_DEVICES": "0"})
    xong = sorted(os.path.basename(x) for x in glob.glob(f"{W}/out/*.mp4"))
    ghi("KET THUC ma thoat", rc, ";", len(xong), "/", len(c["jobs"]), "video;", int((time.time() - t) / 60), "phut;", xong)
    shutil.rmtree(f"{W}/lat", ignore_errors=True)
    sys.exit(0 if len(xong) == len(c["jobs"]) else 1)


if __name__ == "__main__":
    main()
