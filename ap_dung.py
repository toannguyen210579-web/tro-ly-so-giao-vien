#!/usr/bin/env python3
"""Áp các thay đổi của Nguyen Toan Studio lên mã OpenReel Video (giấy phép MIT).

Chạy: python3 ap_dung.py <thư mục mã OpenReel>
Mỗi thay đổi kiểm tra chuỗi gốc có đúng một lần; không khớp thì dừng với lỗi
(để biết bản OpenReel đã đổi, không âm thầm bỏ qua).
"""
import json, pathlib, re, shutil, sys

UP = pathlib.Path(sys.argv[1]).resolve()
TEN = "NTS Dựng Phim"
TEN_DAI = "NTS Dựng Phim · Nguyen Toan Studio"


def sua(rel, cu, moi, so_lan=1):
    p = UP / rel
    s = p.read_text(encoding="utf-8")
    n = s.count(cu)
    if n != so_lan:
        sys.exit(f"LỖI {rel}: tìm thấy {n} lần, cần {so_lan}: {cu[:70]!r}")
    p.write_text(s.replace(cu, moi), encoding="utf-8")
    print("đã sửa", rel)


web = "apps/web"

# 1. Tên trên thẻ trình duyệt, màn hình chào, trang chia sẻ
sua(f"{web}/index.html", "<title>OpenReel Video - Professional Video Editor</title>", f"<title>{TEN_DAI}</title>")
sua(f"{web}/src/components/welcome/WelcomeScreen.tsx", "                  Open Reel Video\n", f"                  {TEN}\n")
sua(f"{web}/src/pages/SharePage.tsx", '<a href="#/editor">Open Reel Video</a>', f'<a href="#/editor">{TEN}</a>')

# 2. Tệp manifest (cài như ứng dụng)
mp = UP / web / "public/manifest.json"
m = json.loads(mp.read_text(encoding="utf-8"))
m["name"], m["short_name"] = TEN_DAI, TEN
m["description"] = "Dựng phim ngay trên trình duyệt: dòng thời gian, chữ động, phụ đề, xuất MP4. Dựa trên OpenReel Video (MIT)."
m["lang"] = "vi"
mp.write_text(json.dumps(m, ensure_ascii=False, indent=2), encoding="utf-8")
print("đã sửa manifest.json")

# 3. Tắt mọi dịch vụ đám mây của OpenReel (chia sẻ, đồng bộ): không gửi dữ liệu người dùng ra máy chủ ngoài
sua(f"{web}/src/config/api-endpoints.ts", '  : "https://api.openreel.video";', '  : "/khong-dung-dich-vu-ngoai";')
sua(f"{web}/src/config/api-endpoints.ts", 'isDev ? OPENREEL_CLOUD_URL : "https://openreel-3pq.pages.dev/api";', 'isDev ? OPENREEL_CLOUD_URL : "/khong-dung-dich-vu-ngoai";')
# PostHog chỉ bật khi có khóa VITE_PUBLIC_POSTHOG_*; máy đóng gói không đặt khóa này. Chặn thêm cho chắc.
sua(f"{web}/src/hooks/useAnalytics.ts", "const analyticsKey = import.meta.env.VITE_PUBLIC_POSTHOG_KEY;", "const analyticsKey = undefined as string | undefined;")

# 4. Tiếng Việt là ngôn ngữ mặc định khi máy không khai báo ngôn ngữ nào có trong app
sua("packages/i18n/src/index.ts", '    if (match) return match;\n  }\n  return "en";', '    if (match) return match;\n  }\n  return "vi";')
sua("packages/i18n/src/index.ts", 'let snapshot: LanguageSnapshot = { preference: "system", locale: "en" };', 'let snapshot: LanguageSnapshot = { preference: "system", locale: "vi" };')
# Chưa chọn ngôn ngữ thì dùng tiếng Việt (không theo ngôn ngữ máy); người dùng vẫn đổi được trong Cài đặt
sua("packages/i18n/src/index.ts", '  const preference: LanguagePreference = saved ?? "system";', '  const preference: LanguagePreference = saved ?? "vi";')

# 5. Trong bản dịch tiếng Việt, gọi đúng tên app (chỉ sửa phần dịch, giữ nguyên khóa tiếng Anh)
vp = UP / "packages/i18n/src/vi.json"
v = json.loads(vp.read_text(encoding="utf-8"))
dem = 0
for k, val in v.items():
    if isinstance(val, str) and re.search(r"Open ?Reel", val):
        v[k] = re.sub(r"Open ?Reel( Video)?", TEN, val)
        dem += 1
vp.write_text(json.dumps(v, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
print(f"đã sửa vi.json: {dem} câu")

# 6. Định tuyến: dùng chế độ một trang của Cloudflare Workers thay cho _redirects kiểu Pages
(UP / web / "public/_redirects").unlink()
print("đã bỏ public/_redirects")

# 7. Giữ thông báo bản quyền MIT của OpenReel trong bản phát hành
shutil.copy(UP / "LICENSE", UP / web / "public/giay-phep-openreel.txt")
(UP / web / "public/nguon-goc.txt").write_text(
    f"{TEN} do Nguyen Toan Studio phát triển trên nền OpenReel Video\n"
    "(https://github.com/Augani/openreel-video), giấy phép MIT, xem giay-phep-openreel.txt.\n",
    encoding="utf-8")
print("đã thêm giấy phép")
print("XONG")
