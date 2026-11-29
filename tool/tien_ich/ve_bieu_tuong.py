"""Vẽ biểu tượng TouchDone: nền chuyển ngọc - xanh - tím (kiểu số, hiện đại), tờ giấy trắng có dấu tích lớn,
ngôi sao AI ở góc, vòng chạm nhẹ. Chạy: python3 tool/tien_ich/ve_bieu_tuong.py
-> assets/icon/touchdone_icon.png (1024, nền đầy) và touchdone_icon_foreground.png (Android, nền trong)."""
import math
from PIL import Image, ImageDraw, ImageFilter

S = 4
N = 1024 * S
C1, C2, C3 = (6, 182, 212), (59, 91, 253), (139, 61, 255)


def chuyen(t):
    if t < 0.5:
        a, b, u = C1, C2, t / 0.5
    else:
        a, b, u = C2, C3, (t - 0.5) / 0.5
    return tuple(round(a[i] + (b[i] - a[i]) * u) for i in range(3))


def nen():
    nho = 256
    im = Image.new('RGB', (nho, nho))
    px = im.load()
    for y in range(nho):
        for x in range(nho):
            px[x, y] = chuyen((x + y) / (2 * (nho - 1)))
    return im.resize((N, N), Image.BICUBIC)


def hinh(lop, k=1.0):
    d = ImageDraw.Draw(lop)

    def P(x, y):
        return (N / 2 + (x - 512) * k * S, N / 2 + (y - 512) * k * S)

    def r(v):
        return v * k * S
    # bóng tờ giấy
    bong = Image.new('RGBA', lop.size, (0, 0, 0, 0))
    ImageDraw.Draw(bong).rounded_rectangle([P(268, 228), P(732, 846)], radius=r(70), fill=(20, 20, 80, 90))
    bong = bong.filter(ImageFilter.GaussianBlur(r(28)))
    lop.alpha_composite(bong)
    # tờ giấy trắng, góc gập trên phải
    d.rounded_rectangle([P(258, 196), P(722, 812)], radius=r(70), fill=(255, 255, 255, 255))
    d.polygon([P(600, 196), P(722, 196), P(722, 318)], fill=(214, 226, 255, 255))
    # ba dòng chữ mờ
    for i, w in enumerate((330, 270, 300)):
        y = 300 + i * 70
        d.rounded_rectangle([P(330, y), P(330 + w, y + 26)], radius=r(13), fill=(205, 214, 240, 255))
    # dấu tích lớn màu chuyển (vẽ trên lớp riêng rồi tô màu)
    m = Image.new('L', lop.size, 0)
    dm = ImageDraw.Draw(m)
    pts = [P(352, 600), P(462, 704), P(660, 488)]
    dm.line(pts, fill=255, width=round(r(78)), joint='curve')
    for q in pts:
        rr = r(39)
        dm.ellipse([q[0] - rr, q[1] - rr, q[0] + rr, q[1] + rr], fill=255)
    mau = Image.new('RGBA', lop.size)
    md = ImageDraw.Draw(mau)
    for i in range(0, lop.size[0], 8):
        c = chuyen(i / lop.size[0])
        md.line([(i, 0), (i, lop.size[1])], fill=c + (255,), width=8)
    lop.paste(mau, (0, 0), m)
    # ngôi sao AI bốn cánh ở góc trên phải
    cx, cy = P(770, 238)

    def sao(cx, cy, R, mau):
        nhon = []
        for j in range(8):
            g = math.pi / 4 * j - math.pi / 2
            rr = R if j % 2 == 0 else R * 0.32
            nhon.append((cx + rr * math.cos(g), cy + rr * math.sin(g)))
        d.polygon(nhon, fill=mau)
    sao(cx, cy, r(120), (255, 255, 255, 255))
    sao(cx, cy, r(64), (255, 214, 90, 255))
    sao(*P(858, 372), r(46), (255, 255, 255, 235))


im = nen().convert('RGBA')
hinh(im)
im.convert('RGB').resize((1024, 1024), Image.LANCZOS).save('assets/icon/touchdone_icon.png')
fg = Image.new('RGBA', (N, N), (0, 0, 0, 0))
hinh(fg, k=0.6)
fg.resize((1024, 1024), Image.LANCZOS).save('assets/icon/touchdone_icon_foreground.png')
print('ok')
