# NTS Dựng Phim (nhánh dung-phim)

App dựng phim chạy trên trình duyệt của Nguyen Toan Studio, xây trên nền
[OpenReel Video](https://github.com/Augani/openreel-video) (giấy phép MIT, giữ nguyên thông báo bản quyền
trong bản phát hành: `giay-phep-openreel.txt`).

Nhánh này KHÔNG chép toàn bộ mã OpenReel. Máy đóng gói lấy mã OpenReel đúng commit trong `UPSTREAM_COMMIT`,
chạy `ap_dung.py` để áp thay đổi của mình, đóng gói, rồi đưa thư mục `dist` lên Cloudflare Worker `dung-phim`
(https://dung-phim.toannguyen210579.workers.dev). Đẩy lên nhánh là tự chạy; kết quả ở nhánh `dung-phim-ket-qua`.

Thay đổi giai đoạn 1: tên app, tiếng Việt mặc định, tắt dịch vụ đám mây và thống kê của OpenReel
(không gửi dữ liệu người dùng ra ngoài), giữ giấy phép.

## Phần riêng của Nguyen Toan Studio (thư mục `nts/`)
- `giong-viet.ts`: gọi Gemini đọc lời tiếng Việt một lần, tìm chỗ ngừng giữa các câu để làm phụ đề khớp giọng.
- `GiongVietPanel.tsx`: ô "Giọng đọc tiếng Việt" trong Âm thanh > Văn bản thành giọng nói. Khóa Gemini do người dùng dán, chỉ lưu trên máy họ.
- `ban-do/bach-dang.ts`, `ban-do/xuat-phim.ts`, `BanDoPanel.tsx`: thẻ "Bản đồ" trong mục Tạo, dựng đoạn phim bản đồ trận đánh (mẫu đầu: Bạch Đằng 1288), sửa chữ, xem trước, mã hóa MP4 trong trình duyệt, đưa vào phim.
- `nts-public/`: địa hình, đường sông của mẫu bản đồ và phông Montserrat, Lora (giấy phép SIL OFL), phục vụ ở `/nts/`.
