# App game (iPhone, Android) bằng Capacitor + AdMob

Mỗi game web đã làm cho cổng game được đóng thành app riêng, không sửa mã game: một lớp nối nhỏ
(`<game>/ban_app/ban_app.js`) giả đúng SDK cổng mà game đã có sẵn, nhưng chạy bằng AdMob và bộ nhớ của máy.

| Thư mục | Tên app (vi / en) | Mã gói | Bản game | Lớp nối giả SDK | Nhánh kết quả |
|---|---|---|---|---|---|
| `sky-raid-ace/` | Phi Công Đột Kích / Sky Raid Ace | vn.vietnamtieudiem.skyraidace | Sky Raid 8.6, bản dựng thường | CrazyGames SDK v3 | `sky-raid-app-ket-qua` |
| `shipper-sai-gon/` | Shipper Sài Gòn / Saigon Shipper | vn.vietnamtieudiem.shippersaigon | Shipper 0.21, `node build.mjs --pg` | Playgama Bridge v2 | `shipper-app-ket-qua` |

## Cấu trúc
- `chung/admob.js`: quảng cáo AdMob (xen kẽ, thưởng), biểu mẫu đồng ý của Google, lưu tiến độ vào Preferences, tạm dừng khi rời app.
- `chung/dung.mjs`: chép `game/` vào `www/` và chèn lớp nối (cách chèn đặt trong `app.json`).
- `chung/dung_native.mjs`: sửa dự án Android sinh ra (tên Anh, Việt, mã AdMob, phiên bản, ký); đọc giá trị trong `app.json` cho bước iPhone.
- `<game>/app.json`: mã gói, tên, mã ứng dụng AdMob, cách chèn lớp nối, nguồn của bản game.
- `<game>/ban_app/quang_cao.json`: mã đơn vị quảng cáo (hiện là MÃ THỬ của Google).
- Workflow: `.github/workflows/app_game_dong_goi.yml` (dùng chung) và `app_game_<game>.yml` (mỗi game một tệp, chạy khi đẩy thay đổi).

## Cập nhật bản game
Lấy bản mới nhất từ trang chơi thử của game (Sky Raid: `index.html`; Shipper: dựng lại từ `nguon/` bằng `node build.mjs --pg`),
chép vào `<game>/game/`, đẩy lên nhánh `noi-may-chu` là workflow tự đóng gói lại.

## Việc còn lại trước khi lên kho
1. Tạo app trên AdMob, thay mã thử trong `app.json` (mã ứng dụng) và `ban_app/quang_cao.json` (mã đơn vị), đặt `"thu": false`.
2. Tạo app trên App Store Connect (mã gói đã đăng ký tự động), rồi chạy workflow với `tai_len_testflight = co`.
3. Bản Android đang ký bằng khóa thử công khai `tool/khoa_thu.jks`: phải thay bằng khóa tải lên riêng, giữ kín, trước khi tải lên Google Play.
4. Biểu tượng app, ảnh màn hình, mô tả, trang chính sách quyền riêng tư.
