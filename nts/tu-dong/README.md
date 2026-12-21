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
