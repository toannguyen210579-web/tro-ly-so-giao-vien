"""Dựng ảnh giới thiệu TeachDesk cho App Store từ ảnh chụp của máy kiểm tra (nhánh anh-quoc-te).
Chạy: python3 tool/quoc_te/anh_kho.py <thư mục ảnh chụp> <thư mục ra> [iphone|ipad]
iPhone 6,3 inch: 1206 x 2622. iPad 13 inch: 2064 x 2752."""
import sys
from PIL import Image, ImageDraw, ImageFont

VAO, RA = sys.argv[1], sys.argv[2]
LOAI = sys.argv[3] if len(sys.argv) > 3 else 'iphone'
W, H = (1206, 2622) if LOAI == 'iphone' else (2064, 2752)
PHONG = 'assets/fonts/BeVietnamPro-Bold.ttf'
BO = [
    ('01_trang_chu_en', 'Your classroom\ntools in one app'),
    ('04_goi_ten_en', 'Pick a student\nat random'),
    ('05_chia_nhom_en', 'Make groups\nin one tap'),
    ('11_gio_the_en', 'Read the whole class\nwith answer cards'),
    ('06_diem_danh_en', 'Take attendance\nin seconds'),
    ('03_dong_ho_en', 'A big timer\nfor the big screen'),
]


def nen():
    im = Image.new('RGB', (W, H))
    d = ImageDraw.Draw(im)
    a, b = (58, 64, 200), (124, 58, 237)
    for y in range(H):
        t = y / (H - 1)
        d.line([(0, y), (W, y)], fill=tuple(round(a[i] + (b[i] - a[i]) * t) for i in range(3)))
    return im


for i, (ten, chu) in enumerate(BO, 1):
    im = nen()
    d = ImageDraw.Draw(im)
    co = round(W * 0.078) if LOAI == 'iphone' else round(W * 0.052)
    f = ImageFont.truetype(PHONG, co)
    y = round(H * 0.045)
    for dong in chu.split('\n'):
        w = d.textlength(dong, font=f)
        d.text(((W - w) / 2, y), dong, font=f, fill='white')
        y += round(co * 1.22)
    a = Image.open(f'{VAO}/{ten}.png').convert('RGB')
    tren = y + round(H * 0.03)
    cao = H - tren - round(H * 0.035)
    rong = round(a.width * cao / a.height)
    if rong > W * 0.86:
        rong = round(W * 0.86)
        cao = round(a.height * rong / a.width)
    a = a.resize((rong, cao), Image.LANCZOS)
    r = round(rong * 0.065)
    mat = Image.new('L', (rong, cao), 0)
    ImageDraw.Draw(mat).rounded_rectangle([0, 0, rong, cao], radius=r, fill=255)
    x = (W - rong) // 2
    v = round(rong * 0.012)
    d.rounded_rectangle([x - v, tren - v, x + rong + v, tren + cao + v], radius=r + v, fill=(255, 255, 255))
    im.paste(a, (x, tren), mat)
    im.save(f'{RA}/{LOAI}_{i:02d}.png')
    print(f'{LOAI}_{i:02d}.png', im.size)
