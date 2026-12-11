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
- `ban-do/kich-ban.ts`: bộ vẽ bản đồ chung theo tệp kịch bản dữ liệu (đất, biên giới, núi, sông, nhà, đường hành quân, quân, đám đông, mũi tên, pháo nổ, khoanh, chú thích, máy quay). Mỗi trận mới chỉ là một tệp JSON.
- `cong-cu/ban-do/tao_kich_ban.py`: công cụ tạo tệp kịch bản từ dữ liệu Natural Earth 1:50m (phạm vi công cộng); đã có Inca 1532 hành quân tới Cajamarca và phục kích ở Cajamarca (số liệu theo kịch bản clip 1 đã soát).
- `phim-de-tai.ts`, `PhimDeTaiPanel.tsx`: thẻ "Đề tài" trong mục Tạo AI: Gemini soạn lời chia cảnh (người dùng sửa), tìm video kho (Pexels, Pixabay nếu có khóa; Wikimedia Commons không cần khóa), dựng bản nháp có giọng, phụ đề, video đúng thời lượng từng cảnh, thẻ chờ cho cảnh bản đồ/AI, ghi nguồn video.
- `cong-cu/bang-dung/bang_dung_sang_oreel.py` (11/12/2026): đổi bảng dựng của xưởng phim (cảnh, đoạn nguồn, tiếng đã trộn, phụ đề, chữ, nhãn AI) thành tệp dự án `.oreel` trỏ vào vật liệu trên ổ D của máy bàn; mẫu `bang_dung_mau.json`. Bản máy tính 0.9.0 tự đặt thư mục theo dõi `D:\VIET NAM TIEU DIEM\APP NTS DUNG PHIM\hang-dung` (thả `.oreel` vào là app tự xuất MP4 1080p vào `hang-dung\xong`).
