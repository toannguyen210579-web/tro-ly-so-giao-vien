"""Dựng ảnh kho ứng dụng cho TouchDone từ ảnh chụp màn hình (29/11/2026).

python3 tool/tien_ich/anh_kho.py <thư mục ảnh chụp> <tiếng vi|en> <máy dien-thoai|ipad> <kiểu A|B> <thư mục ra>
Ảnh chụp tên td_<tiếng>_<số>_<tên>.png (integration_test/xem_touchdone_test.dart).
Ra: iPhone 6,9 inch 1320×2868 và 6,3 inch 1206×2622, Google Play 1080×1920 (từ ảnh điện thoại); iPad 13 inch 2064×2752.
Kiểu A: nền chuyển màu xanh ngọc → xanh dương → tím như biểu tượng, chữ trắng. Kiểu B: nền sáng, khối màu mờ, chữ màu đậm.
Không ghi giá, xếp hạng, "số 1" (quy định Google Play, App Store)."""
import os
import sys
from PIL import Image, ImageDraw, ImageFilter, ImageFont

PHONG = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'assets', 'fonts')
DAM = os.path.join(PHONG, 'BeVietnamPro-Bold.ttf')
THUONG = os.path.join(PHONG, 'BeVietnamPro-Regular.ttf')

# (mã ảnh chụp, dòng lớn, dòng nhỏ) theo thứ tự trên kho: AI trước
CHU = {
    'vi': [
        ('10_hoi_chu', 'Hỏi AI mọi điều', 'Viết tin nhắn, đơn từ trong vài giây'),
        ('12_hoi_anh', 'Chụp giấy tờ, AI giải thích', 'Biết ngay cần làm gì, trước ngày nào'),
        ('22_dich_ket_qua', 'Dịch tài liệu bằng AI', 'Dịch chữ, ảnh, tệp PDF và Word'),
        ('01_trang_chu', 'Việc giấy tờ, một chạm là xong', 'Miễn phí, không cần tài khoản'),
        ('30_sang_word', 'Chụp chữ sang Word', 'Nhận chữ ngay trên máy'),
        ('40_quet', 'Quét giấy tờ thành PDF', 'Gộp nhiều trang, gửi đi ngay'),
        ('50_doc_to', 'Đọc to, nói thành chữ', 'Nghe văn bản, nói để gõ'),
    ],
    'en': [
        ('10_hoi_chu', 'Ask AI anything', 'Messages and letters in seconds'),
        ('12_hoi_anh', 'Snap a document, AI explains', 'Know what to do and by when'),
        ('22_dich_ket_qua', 'Translate with AI', 'Text, photos, PDF and Word files'),
        ('01_trang_chu', 'Paperwork done in one tap', 'Free, no account needed'),
        ('30_sang_word', 'Photo to Word', 'Text recognized on your phone'),
        ('40_quet', 'Scan to PDF', 'Combine pages, share instantly'),
        ('50_doc_to', 'Read aloud and dictate', 'Listen to text, speak to type'),
    ],
}
MAU = [(0x14, 0xC8, 0xE0), (0x3B, 0x5B, 0xFD), (0x8E, 0x3B, 0xF6)]  # như biểu tượng TouchDone


def chuyen_mau(w, h, mau, xoay=0.0):
    """Nền chuyển màu chéo qua 3 màu."""
    nen = Image.new('RGB', (w, h))
    px = nen.load()
    for y in range(h):
        for x in range(0, w, 2):
            t = (x / w * (0.35 + xoay) + y / h * (0.65 - xoay))
            t = min(max(t, 0), 1)
            if t < 0.5:
                a, b, k = mau[0], mau[1], t / 0.5
            else:
                a, b, k = mau[1], mau[2], (t - 0.5) / 0.5
            c = tuple(int(a[i] + (b[i] - a[i]) * k) for i in range(3))
            px[x, y] = c
            if x + 1 < w:
                px[x + 1, y] = c
    return nen


def nen_b(w, h):
    """Nền sáng, vài khối màu lớn làm mờ."""
    nen = Image.new('RGB', (w, h), (246, 248, 255))
    lop = Image.new('RGB', (w, h), (246, 248, 255))
    d = ImageDraw.Draw(lop)
    r = int(w * 0.55)
    d.ellipse([-r * 0.4, -r * 0.3, r * 0.9, r * 0.9], fill=(170, 236, 246))
    d.ellipse([w - r * 0.8, h * 0.18, w + r * 0.5, h * 0.18 + r * 1.2], fill=(206, 196, 255))
    d.ellipse([-r * 0.3, h - r * 0.9, r * 1.0, h + r * 0.3], fill=(190, 205, 255))
    lop = lop.filter(ImageFilter.GaussianBlur(w // 9))
    return Image.blend(nen, lop, 0.9)


def bo_goc(im, r):
    m = Image.new('L', im.size, 0)
    ImageDraw.Draw(m).rounded_rectangle([0, 0, im.width - 1, im.height - 1], r, fill=255)
    return m


def khung_may(chup, rong, ipad=False):
    """Ảnh chụp trong khung máy viền đen bo góc."""
    k = rong / chup.width
    trong = chup.resize((rong, int(chup.height * k)), Image.LANCZOS)
    vien = int(rong * (0.028 if ipad else 0.035))
    r_trong = int(rong * (0.045 if ipad else 0.11))
    w, h = trong.width + 2 * vien, trong.height + 2 * vien
    may = Image.new('RGBA', (w, h), (0, 0, 0, 0))
    ImageDraw.Draw(may).rounded_rectangle([0, 0, w - 1, h - 1], r_trong + vien, fill=(18, 20, 28, 255))
    may.paste(trong, (vien, vien), bo_goc(trong, r_trong))
    return may


def viet_giua(d, y, chu, phong, mau, rong, le):
    """Viết chữ căn giữa, tự xuống dòng; trả về y sau dòng cuối."""
    tu, dong, ht = chu.split(), [], ''
    for t in tu:
        thu = (ht + ' ' + t).strip()
        if d.textlength(thu, font=phong) <= rong - 2 * le:
            ht = thu
        else:
            dong.append(ht)
            ht = t
    dong.append(ht)
    cao = phong.size * 1.22
    for l in dong:
        d.text(((rong - d.textlength(l, font=phong)) / 2, y), l, font=phong, fill=mau)
        y += cao
    return y


def dung(chup, lon, nho, w, h, kieu, ipad=False):
    nen = (chuyen_mau(w, h, MAU) if kieu == 'A' else nen_b(w, h)).convert('RGBA')
    d = ImageDraw.Draw(nen)
    le = int(w * 0.07)
    f1 = ImageFont.truetype(DAM, int(w * (0.062 if ipad else 0.083)))
    f2 = ImageFont.truetype(THUONG, int(w * (0.033 if ipad else 0.045)))
    m1 = (255, 255, 255) if kieu == 'A' else (28, 32, 80)
    m2 = (236, 242, 255) if kieu == 'A' else (70, 78, 120)
    y = viet_giua(d, int(h * 0.045), lon, f1, m1, w, le)
    y = viet_giua(d, y + int(h * 0.008), nho, f2, m2, w, le)
    may = khung_may(chup, int(w * (0.80 if ipad else 0.78)), ipad)
    y_may = int(y + h * 0.03)
    # bóng đổ dưới máy
    bong = Image.new('RGBA', nen.size, (0, 0, 0, 0))
    x_may = (w - may.width) // 2
    ImageDraw.Draw(bong).rounded_rectangle([x_may + 10, y_may + 30, x_may + may.width - 10, y_may + may.height + 30], 80,
                                           fill=(10, 10, 40, 110 if kieu == 'A' else 70))
    nen = Image.alpha_composite(nen, bong.filter(ImageFilter.GaussianBlur(40)))
    nen.alpha_composite(may, (x_may, y_may))  # phần dưới máy tràn khỏi ảnh, như ảnh kho thường làm
    return nen.convert('RGB')


def main():
    vao, tieng, loai, kieu, ra = sys.argv[1:6]
    os.makedirs(ra, exist_ok=True)
    ipad = loai == 'ipad'
    so = 0
    for ma, lon, nho in CHU[tieng]:
        p = os.path.join(vao, f'td_{tieng}_{ma}.png')
        if not os.path.exists(p):
            print('thieu', p)
            continue
        so += 1
        chup = Image.open(p).convert('RGB')
        if ipad:
            dung(chup, lon, nho, 2064, 2752, kieu, True).save(os.path.join(ra, f'ipad_13_{tieng}_{so:02d}.png'))
        else:
            a = dung(chup, lon, nho, 1320, 2868, kieu)
            a.save(os.path.join(ra, f'iphone_69_{tieng}_{so:02d}.png'))
            a.resize((1206, 2622), Image.LANCZOS).save(os.path.join(ra, f'iphone_63_{tieng}_{so:02d}.png'))
            dung(chup, lon, nho, 1080, 1920, kieu).save(os.path.join(ra, f'play_{tieng}_{so:02d}.png'))
    if not ipad:
        p = os.path.join(vao, f'td_{tieng}_10_hoi_chu.png')
        if os.path.exists(p):
            anh_noi_bat(Image.open(p).convert('RGB'), tieng, os.path.join(ra, f'play_noi_bat_{tieng}_1024x500.png'))
    print('xong', so, 'anh', tieng, loai, kieu)



def anh_noi_bat(chup, tieng, ra):
    """Ảnh nổi bật Google Play 1024×500: biểu tượng, tên, câu giới thiệu, máy có màn Hỏi AI."""
    w, h = 1024, 500
    nen = chuyen_mau(w, h, MAU, 0.25).convert('RGBA')
    d = ImageDraw.Draw(nen)
    goc = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'assets', 'icon', 'touchdone_icon.png')
    bt = Image.open(goc).convert('RGBA').resize((120, 120), Image.LANCZOS)
    bt.putalpha(bo_goc(bt, 27))  # biểu tượng bo góc như trên máy
    nen.alpha_composite(bt, (60, 70))
    ten = 'Tiện ích số Một chạm' if tieng == 'vi' else 'TouchDone'
    cau = ('Trợ lý AI và văn phòng bỏ túi' if tieng == 'vi' else 'Your AI assistant and pocket office')
    phu = ('Hỏi AI · Dịch · Quét PDF · Ảnh thẻ · Ảnh sang Word' if tieng == 'vi'
           else 'Ask AI · Translate · Scan to PDF · ID photo · Photo to Word')
    f1 = ImageFont.truetype(DAM, 54 if tieng == 'en' else 44)
    f2 = ImageFont.truetype(DAM, 30)
    f3 = ImageFont.truetype(THUONG, 21)
    d.text((60, 215), ten, font=f1, fill=(255, 255, 255))
    d.text((60, 290), cau, font=f2, fill=(240, 246, 255))
    d.text((60, 345), phu, font=f3, fill=(226, 234, 255))
    may = khung_may(chup, 250)
    nen.alpha_composite(may, (w - may.width - 70, 40))
    nen.convert('RGB').save(ra)


if __name__ == '__main__':
    main()
