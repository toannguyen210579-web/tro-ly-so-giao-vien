#!/usr/bin/env python3
# "Ảnh sống": ảnh tĩnh -> video có chuyển động máy quay theo chiều sâu (2.5D), 8/12/2026.
# Bản của trạm Ảnh sống trong app NTS Dựng Phim (chạy trên máy CPU của Modal), giống claude/cong-cu-anh-song.py
# của xưởng; chỉ khác: thư mục MiDaS lấy theo biến ANH_SONG_DIR.
# Dùng: python3 anh_song.py <anh> <ra.mp4> [kieu] [giay]
#   kieu: day (đẩy vào chậm), lia (lia ngang), day_lia (đẩy vào + lia nhẹ)
#   hiệu ứng thêm bằng biến môi trường: SUONG=0.0-1.0 (sương trôi ở phần xa), LUA=1 (lửa lập lòe chỗ sáng ấm),
#   BUI=1 (bụi bay trong nắng), HAT=1 (hạt phim), HUONG=-1/1 (chiều lia)
# Độ sâu: MiDaS DPT-Hybrid (trọng số tải từ GitHub isl-org/MiDaS, giấy phép MIT).
import os, sys, math, subprocess
import numpy as np, cv2, torch

DIR = os.environ.get("ANH_SONG_DIR") or os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(DIR, "MiDaS"))
W_OUT, H_OUT, FPS = 1920, 1080, 30


def do_sau(img_rgb):
    from midas.dpt_depth import DPTDepthModel
    from midas.transforms import Resize, NormalizeImage, PrepareForNet
    from torchvision.transforms import Compose
    m = DPTDepthModel(path=os.path.join(DIR, "w/dpt_hybrid_384.pt"), backbone="vitb_rn50_384", non_negative=True)
    m.eval()
    tf = Compose([Resize(384, 384, resize_target=None, keep_aspect_ratio=True, ensure_multiple_of=32,
                         resize_method="minimal", image_interpolation_method=cv2.INTER_CUBIC),
                  NormalizeImage(mean=[0.5, 0.5, 0.5], std=[0.5, 0.5, 0.5]), PrepareForNet()])
    x = torch.from_numpy(tf({"image": img_rgb / 255.0})["image"]).unsqueeze(0)
    with torch.no_grad():
        p = m(x)
        p = torch.nn.functional.interpolate(p.unsqueeze(1), size=img_rgb.shape[:2], mode="bicubic",
                                            align_corners=False).squeeze().numpy()
    d = (p - np.percentile(p, 1)) / (np.percentile(p, 99.5) - np.percentile(p, 1) + 1e-6)
    return np.clip(d, 0, 1).astype(np.float32)  # 1 = gần, 0 = xa


def lam_min(d, img):
    # Làm mịn độ sâu nhưng giữ mép vật (lọc song phương theo màu ảnh), rồi nới vùng gần ra một chút
    # để mép tiền cảnh không bị xé.
    g = cv2.ximgproc.guidedFilter(img, d, 8, 1e-3) if hasattr(cv2, "ximgproc") else cv2.bilateralFilter(d, 9, 0.1, 7)
    g = cv2.GaussianBlur(g, (0, 0), 1.5)
    g = cv2.dilate(g, np.ones((5, 5), np.uint8))
    return np.clip(g, 0, 1)


def nhieu(h, w, t, sc, seed):
    # Nhiễu mây mịn: cộng vài tầng nhiễu ngẫu nhiên phóng to, trôi theo thời gian.
    rng = np.random.default_rng(seed)
    out = np.zeros((h, w), np.float32)
    amp = 1.0
    for k in range(4):
        n = max(2, int(sc * (2 ** k)))
        base = rng.random((n + 2, n * 2 + 2)).astype(np.float32)
        big = cv2.resize(base, (w * 2, h + h // n * 2), interpolation=cv2.INTER_CUBIC)
        ox = int((t * (30 + 12 * k)) % w)
        out += amp * big[: h, ox: ox + w]
        amp *= 0.5
    out -= out.min()
    return out / (out.max() + 1e-6)


def main():
    src, ra = sys.argv[1], sys.argv[2]
    kieu = sys.argv[3] if len(sys.argv) > 3 else "day_lia"
    giay = float(sys.argv[4]) if len(sys.argv) > 4 else 8.0
    suong = float(os.environ.get("SUONG", "0"))
    lua = os.environ.get("LUA") == "1"
    bui = os.environ.get("BUI") == "1"
    hat = os.environ.get("HAT", "1") == "1"
    huong = float(os.environ.get("HUONG", "1"))

    bgr = cv2.imread(src, cv2.IMREAD_COLOR)
    # Đưa ảnh về khung 16:9 lớn hơn khung ra 8% để có chỗ chuyển động
    H0, W0 = bgr.shape[:2]
    sc = max(W_OUT * 1.08 / W0, H_OUT * 1.08 / H0)
    img = cv2.resize(bgr, (round(W0 * sc), round(H0 * sc)), interpolation=cv2.INTER_LANCZOS4)
    if sc > 1.05:  # ảnh Flow 1376x768 phải phóng lên: làm nét nhẹ
        bl = cv2.GaussianBlur(img, (0, 0), 1.2)
        img = cv2.addWeighted(img, 1.35, bl, -0.35, 0)
    H, W = img.shape[:2]
    rgb = cv2.cvtColor(img, cv2.COLOR_BGR2RGB)
    d_raw = do_sau(rgb.astype(np.float32))
    d = lam_min(d_raw, img)

    n = int(giay * FPS)
    yy, xx = np.mgrid[0:H_OUT, 0:W_OUT].astype(np.float32)
    cx, cy = W / 2.0, H / 2.0
    # tọa độ khung ra quy về ảnh (khung ra nằm giữa ảnh)
    bx = xx + (W - W_OUT) / 2.0
    by = yy + (H - H_OUT) / 2.0
    img_f = img.astype(np.float32)
    lum = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY).astype(np.float32) / 255.0
    hsv = cv2.cvtColor(img, cv2.COLOR_BGR2HSV)
    am = ((hsv[..., 0] < 25) | (hsv[..., 0] > 170)) & (hsv[..., 1] > 90) & (hsv[..., 2] > 150)
    mask_lua = cv2.GaussianBlur(am.astype(np.float32), (0, 0), 3)
    rng = np.random.default_rng(7)

    p = subprocess.Popen(["ffmpeg", "-y", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "bgr24",
                          "-s", f"{W_OUT}x{H_OUT}", "-r", str(FPS), "-i", "-", "-c:v", "libx264", "-preset", "veryfast",
                          "-crf", "17", "-pix_fmt", "yuv420p", "-movflags", "+faststart", ra], stdin=subprocess.PIPE)
    for f in range(n):
        u = f / max(1, n - 1)
        e = u * u * (3 - 2 * u)  # đi êm đầu cuối
        if kieu == "day":
            zoom, tx, ty, par = 1.0 + 0.06 * e, 0.0, -8.0 * e, 0.0
        elif kieu == "lia":
            zoom, tx, ty, par = 1.02, huong * (-45 + 90 * e), 0.0, 1.0
        else:
            zoom, tx, ty, par = 1.0 + 0.05 * e, huong * (-22 + 44 * e), -6.0 * e, 0.6
        dolly = 0.045 * e  # vật gần to ra nhanh hơn vật xa
        # Lấy mẫu ngược có lặp: tìm điểm nguồn mà sau khi dịch theo độ sâu rơi đúng vào điểm ra
        sx, sy = bx.copy(), by.copy()
        for _ in range(3):
            dd = cv2.remap(d, sx, sy, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
            s = zoom * (1.0 + dolly * dd)
            sx = cx + (bx - cx - tx * (par * dd + (1 - par) * 0.35)) / s
            sy = cy + (by - cy - ty * (0.5 + 0.5 * dd)) / s
        fr = cv2.remap(img_f, sx, sy, cv2.INTER_CUBIC, borderMode=cv2.BORDER_REFLECT)
        dd = cv2.remap(d, sx, sy, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
        t = f / FPS
        if suong > 0:
            nz = nhieu(H_OUT, W_OUT, t, 3, 11)
            xa = np.clip(1.0 - dd * 1.6, 0, 1)
            a = (suong * xa * (0.35 + 0.65 * nz))[..., None]
            fr = fr * (1 - a) + 215.0 * a
        if lua:
            ml = cv2.remap(mask_lua, sx, sy, cv2.INTER_LINEAR)
            nz = nhieu(H_OUT // 4, W_OUT // 4, t * 6, 6, 3 + f % 2)
            nz = cv2.resize(nz, (W_OUT, H_OUT))
            k = (0.78 + 0.45 * nz)[..., None]
            glow = cv2.GaussianBlur(ml, (0, 0), 14)[..., None]
            fr = fr * (1 + (k - 1) * ml[..., None]) + glow * np.array([20, 70, 140], np.float32) * (k - 0.6)
        if bui:
            nz = nhieu(H_OUT, W_OUT, t * 0.6, 8, 21)
            ls = cv2.remap(lum, sx, sy, cv2.INTER_LINEAR)
            fr = fr + (np.clip(nz - 0.62, 0, 1) * 120 * ls)[..., None]
        if hat:
            fr = fr + rng.normal(0, 3.2, (H_OUT, W_OUT, 1)).astype(np.float32)
        p.stdin.write(np.clip(fr, 0, 255).astype(np.uint8).tobytes())
    p.stdin.close()
    p.wait()
    print("xong", ra, n, "khung")


if __name__ == "__main__":
    main()
