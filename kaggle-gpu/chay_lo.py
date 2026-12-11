#!/usr/bin/env python3
# Chạy một lô cảnh phụ Wan 2.2 5B trên Kaggle T4 x2 (8/12/2026).
# Dùng trong sổ Kaggle:  python /kaggle/working/chay_lo.py thd   (thd, phu1, inca...: tệp jobs_<tên>.json)
#   1. Tải wan_run.py mới nhất từ nhánh canh-ai-kaggle (không cần tải lại bộ dữ liệu).
#   2. Cỡ khung đã có số đo sẵn trên T4 (DO_SAN) thì dùng luôn, không chạy thử (đỡ khoảng 35 phút).
#      Chưa có số đo, hoặc đặt CHAY_THU=1: thử 1 cảnh đúng cỡ thật với 4 bước (1280x704x121 khung;
#      hết bộ nhớ thì 81 khung; rồi 832x480).
#   3. Ước phút mỗi cảnh (khử nhiễu + giải nén); quá 90 phút thì hạ còn 20 bước.
#      Lô dài hơn giới hạn 12 giờ một phiên của Kaggle thì chỉ chạy số cảnh vừa đủ, phần còn lại ghi để lô sau.
#   4. Chạy cả lô. Hỏng ngay từ đầu (không ra video nào) khi dùng số đo sẵn thì quay lại cách chạy thử,
#      trừ khi tiến trình bị hệ thống giết (-9, hết RAM): khi đó chạy nốt bằng 1 GPU luôn (sửa 8/12 19h).
#      Tiến trình bị giết giữa chừng (thiếu RAM) thì chạy nốt bằng 1 GPU, chỉ số cảnh còn kịp giờ.
#   Kết quả: /kaggle/working/out/*.mp4, nhật ký log.txt, tóm tắt ket_qua_lo.txt.
import glob, json, math, os, re, shutil, subprocess, sys, time, urllib.request

W = os.environ.get("THU_MUC_LAM", "/kaggle/working")
RAW = "https://raw.githubusercontent.com/toannguyen210579-web/tro-ly-so-giao-vien/canh-ai-kaggle/kaggle-gpu"
PHIM = sys.argv[1] if len(sys.argv) > 1 else "thd"
LOG = f"{W}/log.txt"
KQ = f"{W}/ket_qua_lo.txt"
T0 = time.time()
# Kaggle cắt phiên ở 12 giờ; chừa 30 phút cho cài đặt ô 1 và lưu Output.
GIOI_HAN = float(os.environ.get("GIOI_HAN_GIAY", 11.5 * 3600))
PHU_PHI = 10 * 60  # mỗi lần gọi wan_run: tải/kiểm mô hình, mã hóa câu lệnh, nạp transformer
# Số đo sẵn trên 1 T4, group offload 1 khối/nhóm: (giây khử nhiễu 4 bước, giây giải nén 1 cảnh).
# 8/12/2026 12h13-12h50, phiên tương tác của xưởng, thd_k07_lang_chai: 472 giây/4 bước, giải nén 1340 giây.
DO_SAN = {("T4", 1280, 704, 121): (472, 1340)}
# Chế độ nhanh (FastWan 3 bước, không CFG, giải nén fp16), ƯỚC chưa đo (11/12/2026 23h30): mỗi lượt transformer khoảng
# 60 giây ở cỡ này (phu1 đo 100–131 giây/bước có CFG = 2 lượt) -> 3 bước khoảng 200 giây (ghi dưới dạng giây/4 bước = 267);
# giải nén fp16 + phần nạp chia cho 4 cảnh/nhóm khoảng 480 giây. Lô thật đầu tiên sẽ cho số đo, sửa lại ở đây.
DO_SAN_NHANH = {("T4", 1280, 704, 121): (267, 480)}


def che_do(cfg):
    m = os.environ.get("WAN_MODEL") or cfg.get("model")
    if not m:
        try:
            m = re.search(r'^MAC_DINH = "(\w+)"', open(f"{W}/wan_run.py").read(), re.M).group(1)
        except Exception:
            m = "goc"
    return "nhanh" if ("nhanh" in m or "FastWan" in m) else "goc"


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


def nhan_hat(cfg):
    # Mỗi cảnh chạy HAT hạt giống (WAN_HAT=2 hoặc "hat": 2 trong tệp việc; mặc định 1) để chọn bản đẹp hơn (11/12/2026).
    # Bản thêm có id <id>_s2, seed + 7. Xếp mọi hạt giống 1 trước, rồi hạt giống 2: lô thiếu giờ thì bỏ hạt giống thêm trước.
    hat = int(os.environ.get("WAN_HAT") or cfg.get("hat", 1))
    if hat > 1:
        goc = cfg["jobs"]
        them = []
        for k in range(2, hat + 1):
            for j in goc:
                j2 = dict(j)
                j2["id"] = f"{j['id']}_s{k}"
                j2["seed"] = j.get("seed", 1234) + 7 * (k - 1)
                them.append(j2)
        cfg["jobs"] = goc + them
        ghi("moi canh", hat, "hat giong:", len(goc), "canh ->", len(cfg["jobs"]), "ban")
    return cfg


def bo_hat_them(c):
    c["jobs"] = [j for j in c["jobs"] if not re.search(r"_s\d+$", j["id"])]
    return c


def gpu():
    ten = os.environ.get("GPU_TEN")
    if ten is None:
        try:
            ten = subprocess.run(["nvidia-smi", "-L"], capture_output=True, text=True).stdout
        except Exception:
            ten = ""
    return ten, max(1, len([x for x in ten.splitlines() if x.startswith("GPU")]))


def chay(jobs_path, them=None):
    env = dict(os.environ, WAN_JOBS=jobs_path)
    env.update(them or {})
    return subprocess.call([sys.executable, f"{W}/wan_run.py", "all"], env=env)


def giay_trong_log(pat, tu_dong):
    for ln in open(LOG).read().splitlines()[tu_dong:]:
        m = re.search(pat, ln)
        if m:
            return int(m.group(1))
    return None


def bi_giet(tu_dong):
    # wan_run ghi "LOI: ma thoat [-9, ...]" khi tiến trình con bị hệ thống giết (thường do hết RAM)
    for ln in open(LOG).read().splitlines()[tu_dong:]:
        if "ma thoat [" in ln and re.search(r"-9\b|137", ln):
            return True
    return False


def video_xong():
    return sorted(os.path.basename(x)[:-4] for x in glob.glob(f"{W}/out/*.mp4"))


def xoa_tam():
    for f in glob.glob(f"{W}/out/*.mp4") + glob.glob(f"{W}/lat/lat_*.pt"):
        os.remove(f)


def chay_thu(cfg, p):
    first = cfg["jobs"][0]["id"]
    ghi("thu bo nho voi", first)
    thu = [("1280x704x121", {}), ("1280x704x81", {"frames": 81}), ("832x480x121", {"h": 480, "w": 832, "frames": 121})]
    for ten, sua in thu:
        c = dict(cfg)
        c.update(sua)
        json.dump(c, open(p, "w"), ensure_ascii=False)
        dong = len(open(LOG).read().splitlines())
        t = time.time()
        rc = chay(p, {"WAN_ONLY": first, "WAN_STEPS": "4"})
        kn = giay_trong_log(rf"{re.escape(first)} khu nhieu xong (\d+) giay", dong)
        gn = giay_trong_log(rf"{re.escape(first)} -> mp4 (\d+) giay", dong)
        ghi("thu", ten, "ma thoat", rc, "khu nhieu 4 buoc", kn, "giay, giai nen", gn, "giay, tong", int(time.time() - t), "giay")
        if rc == 0 and kn:
            return ten, c, kn, gn or 0
    return None


def chon_buoc(c, p, kn, gn):
    if che_do(c) == "nhanh":
        c["steps"] = 3
    buoc = int(c.get("steps", 40))
    uoc = kn / 4 * buoc + gn
    if uoc > 90 * 60 and buoc > 20:
        c["steps"] = 20
        ghi(f"uoc {uoc / 60:.0f} phut/canh voi {buoc} buoc > 90 phut -> ha con 20 buoc")
        uoc = kn / 4 * 20 + gn
    json.dump(c, open(p, "w"), ensure_ascii=False)
    return uoc


def con_giay():
    return GIOI_HAN - (time.time() - T0)


def vua_gio(ids, uoc, ngpu):
    # Số cảnh chạy kịp trong giờ còn lại (mỗi GPU một hàng, cảnh chia đều).
    moi_gpu = int((con_giay() - PHU_PHI) // uoc)
    n = max(0, moi_gpu) * ngpu
    return ids[:n], ids[n:]


def main():
    os.makedirs(f"{W}/out", exist_ok=True)
    if not os.environ.get("KHONG_TAI"):
        urllib.request.urlretrieve(f"{RAW}/wan_run.py", f"{W}/wan_run.py")
        if "apply_group_offloading" not in open(f"{W}/wan_run.py").read():  # sua 9/12: chuoi cu enable_group_offload lam lo phu1 bao loi
            ghi("LOI: wan_run.py tai ve khong phai ban moi")
            sys.exit(1)
    open(LOG, "a").close()
    cfg = nhan_hat(json.load(open(tim_jobs())))
    p = f"{W}/jobs_{PHIM}_chay.json"
    ten_gpu, ngpu = gpu()
    ids = [j["id"] for j in cfg["jobs"]]
    ghi("lo", PHIM, len(ids), "canh;", ngpu, "GPU;", ten_gpu.strip().replace("\n", " | ")[:200])
    khoa = ("T4", cfg.get("w", 1280), cfg.get("h", 704), cfg.get("frames", 121))
    nhanh = che_do(cfg) == "nhanh"
    bang = DO_SAN_NHANH if nhanh else DO_SAN
    ghi("che do", "nhanh (FastWan 3 buoc)" if nhanh else "goc (Wan 2.2 5B)")
    so_san = (os.environ.get("CHAY_THU") != "1" and "T4" in ten_gpu and khoa in bang
              and cfg.get("offload", "group") == "group")
    if so_san:
        c = dict(cfg)
        kn, gn = bang[khoa]
        ten = f"{khoa[1]}x{khoa[2]}x{khoa[3]}"
        ghi("dung so do san tren T4:", ten, "khu nhieu", kn, "giay/4 buoc, giai nen", gn, "giay (khong chay thu)")
    else:
        chon = chay_thu(cfg, p)
        if not chon:
            ghi("LOI: ca 3 co khung deu khong chay duoc")
            sys.exit(1)
        ten, c, kn, gn = chon
    uoc = chon_buoc(c, p, kn, gn)
    lam, de_sau = vua_gio(ids, uoc, ngpu)
    ghi(f"CHON {ten}, {c.get('steps')} buoc, uoc {uoc / 60:.0f} phut/canh moi GPU; chay {len(lam)} canh"
        + (f"; de lo sau {len(de_sau)} canh: {de_sau}" if de_sau else ""))
    xoa_tam()
    t = time.time()
    them = {"WAN_ONLY": ",".join(lam)} if de_sau else {}
    dong0 = len(open(LOG).read().splitlines())
    rc = chay(p, them) if lam else 1
    if nhanh and rc != 0 and lam and not video_xong() and not bi_giet(dong0):
        # FastWan hỏng ngay từ đầu (không ra video nào): tự chuyển về Wan 2.2 5B gốc, chạy lô như cũ.
        ghi("che do nhanh ma thoat", rc, "va chua ra video nao -> chuyen ve che do goc (Wan 2.2 5B)")
        os.environ["WAN_MODEL"] = "goc"
        nhanh = False
        c = bo_hat_them(dict(cfg))  # bản gốc chậm gấp nhiều lần: chỉ chạy 1 hạt giống mỗi cảnh
        c.pop("model", None)
        ids = [j["id"] for j in c["jobs"]]
        kn, gn = DO_SAN.get(khoa, (472, 1340))
        uoc = chon_buoc(c, p, kn, gn)
        xoa_tam()
        lam, de_sau = vua_gio(ids, uoc, ngpu)
        ghi(f"CHON lai goc, {c.get('steps')} buoc, uoc {uoc / 60:.0f} phut/canh; chay {len(lam)} canh")
        them = {"WAN_ONLY": ",".join(lam)} if de_sau else {}
        dong0 = len(open(LOG).read().splitlines())
        rc = chay(p, them) if lam else 1
    giet = bi_giet(dong0)
    if giet:
        ghi("lo chinh: tien trinh bi he thong giet (thieu RAM) -> khong chay thu lai, chay not bang 1 GPU")
    if rc != 0 and lam and so_san and not giet and not video_xong():
        ghi("lo chinh ma thoat", rc, "va chua ra video nao -> quay lai chay thu")
        chon = chay_thu(cfg, p)
        if not chon:
            ghi("LOI: ca 3 co khung deu khong chay duoc")
            sys.exit(1)
        ten, c, kn, gn = chon
        uoc = chon_buoc(c, p, kn, gn)
        xoa_tam()
        lam, de_sau = vua_gio(ids, uoc, ngpu)
        ghi(f"CHON lai {ten}, {c.get('steps')} buoc, uoc {uoc / 60:.0f} phut/canh; chay {len(lam)} canh")
        them = {"WAN_ONLY": ",".join(lam)} if de_sau else {}
        rc = chay(p, them) if lam else 1
    if rc != 0:
        con = [i for i in lam if i not in video_xong()]
        lam1, bo = vua_gio(con, uoc, 1)
        ghi("lo chinh ma thoat", rc, "; con thieu", len(con), "canh -> chay not bang 1 GPU", len(lam1), "canh",
            (f"(het gio cho {len(bo)} canh: {bo})" if bo else ""))
        de_sau += bo
        if lam1:
            rc = chay(p, {"CUDA_VISIBLE_DEVICES": "0", "WAN_ONLY": ",".join(lam1)})
    xong = video_xong()
    thieu = [i for i in ids if i not in xong]
    ghi("KET THUC ma thoat", rc, ";", len(xong), "/", len(ids), "video;", int((time.time() - t) / 60), "phut;",
        "xong:", xong, "; thieu:", thieu)
    shutil.rmtree(f"{W}/lat", ignore_errors=True)
    sys.exit(0 if not thieu else 1)


if __name__ == "__main__":
    main()
