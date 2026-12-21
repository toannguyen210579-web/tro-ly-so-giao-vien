# Bản công cộng NTS Dựng Phim: "dựng phim tự động từ kịch bản" (nhánh `ban-cong-cong`, từ 21/12/2026)

Anh chốt 21/12/2026: không đưa app lên kho như một app dựng phim nữa (thị trường đã có Clipchamp, CapCut, Resolve, OpenReel gốc),
mà như app **dựng phim tự động từ kịch bản**: dán kịch bản → chọn mẫu kênh → bấm Dựng. Dòng thời gian OpenReel chỉ để sửa tay sau cùng.
Điện thoại làm phim ngắn dọc (bản web, thêm vào màn hình chính); máy tính làm phim dài (bản Windows, sau là Mac).
Hình có hai chế độ: người dùng tự đưa, máy tự đưa (kho nguồn hợp pháp), và trộn (ảnh người dùng ưu tiên, máy lấp chỗ trống).

## Thư mục này
- `kich-ban.ts`: kịch bản dán vào → cảnh (1–3 câu, 6–12 giây), tên chương, cảnh mở đầu, từ khóa; chạy không cần AI, có khóa Gemini thì điền từ khóa tiếng Anh và loại cảnh (không sửa lời).
- `nguon-hinh.ts`: tìm ảnh ở Openverse, Wikimedia Commons (không cần khóa), Pexels, Pixabay (khóa người dùng); chỉ nhận PD, CC0, CC BY, CC BY-SA và giấy phép Pexels/Pixabay; tự sinh dòng ghi công; ảnh người dùng tự đưa không lọc.
- `mau-kenh.ts`: mẫu kênh (giọng, chữ, màu, nhạc, thước phim cuối, chú thích nguồn, nguồn hình), lưu trên máy người dùng.

## Ghi chú
- Openverse: máy làm việc của Claude bị chặn tên miền `api.openverse.org`; trình duyệt người dùng gọi được, nhưng lượt ẩn danh thấp,
  nên bản chính thức sẽ đi qua một Worker Cloudflare của mình giữ khóa Openverse và bộ đệm (gói miễn phí).
- Nhánh này không kích hoạt máy đóng gói (workflow chỉ chạy ở `dung-phim`). Khi gộp vào `dung-phim`, phần công cộng phải ẩn sau công tắc,
  giữ nguyên chế độ xưởng (thư mục `hang-dung`, `viec`, trạm AI).

## Dựng tự động (21/12/2026 tối)
- `dung.ts`: lập kịch bản (một dòng chủ đề → AI viết; kịch bản dán vào → giữ nguyên lời), chọn hình theo ba chế độ
  (máy tự tìm, ảnh của tôi, trộn; mỗi hình dùng một lần), tải hình (hỏng thì thử ứng viên kế), dựng mỗi cảnh thành đoạn MP4
  ảnh chuyển động (Ken Burns, ảnh lệch khung thì nền mờ), ghi công nguồn ở góc hình, tấm tên phim, tấm cuối tên kênh.
- `../DungTuDongPanel.tsx`: thẻ "Dựng tự động" (đứng đầu mục Tạo AI): một ô chữ, chọn khung, chọn nơi lấy hình, nút Dựng phim.
  Có khóa Gemini thì đọc giọng; chưa có khóa vẫn dựng phim có phụ đề (chưa có giọng). Phụ đề chữ to viền đen.
  Điện thoại giới hạn 3 phút. Xong hiện ô "Nguồn hình" để dán vào mô tả phim.
- Đã thử trên bản dựng OpenReel thật trong trình duyệt không giao diện: ảnh của tôi (ngang), máy tự tìm (dọc), đủ tấm đầu,
  cảnh, phụ đề, tấm cuối. Máy làm việc của Claude không gọi được Openverse, Commons từ trình duyệt nên chưa thử phần tìm hình
  thật trong trình duyệt (hàm tìm đã chạy đúng ở Node).
