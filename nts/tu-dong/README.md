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

## Chuẩn hóa chữ trước khi đọc (21/12/2026 tối)
- `chuan-hoa.ts`: `chuanHoa(cau, tuDienRieng())` đổi số, năm, ngày (d/m/yyyy; d/m chỉ là ngày khi đứng sau từ chỉ thời gian, còn lại là phân số), giờ (8h30, 21:00), tiền, phần trăm, đơn vị, số điện thoại (đọc từng số), tỉ số, khoảng số, số hiệu văn bản (161/2024/NĐ-CP), số La Mã sau "thế kỷ", chữ viết tắt hành chính (UBND, GD&ĐT, TP.HCM...) thành chữ đọc; tên nước ngoài giữ chữ gốc; UNICEF, COVID… viết hoa chữ đầu để máy không đánh vần.
- Chỉ đổi chữ gửi cho máy đọc, phụ đề vẫn giữ chữ gốc (`taoGiongViet({ docThanh })`).
- "Kênh của tôi" có ô "Cách đọc riêng" (mỗi dòng `chữ viết = chữ đọc`), lưu ở máy người dùng (`nts-tu-dien-doc`), áp trước mọi quy tắc khác.
- Đã thử trên bộ 50 câu khó (`thi-giong/bo-de-50-cau.json`): đúng hết phần số, ngày, viết tắt.

## Máy chủ viết kịch bản, lượt, Pro (21/12/2026 tối)
- `may-chu.ts`: mã máy ngẫu nhiên, `layLuot`, `vietKichBanMayChu` (không có khóa Gemini thì gõ chủ đề đi qua máy chủ của studio), `HetLuot`, `nhanLuotThuong` (trang quảng cáo quay về kèm `?phieu=`), khóa Pro lưu ở máy. Openverse đi qua máy chủ trước, lỗi thì gọi thẳng.
- Thẻ Dựng tự động hiện "còn N lượt hôm nay"; hết lượt hiện hộp "Xem quảng cáo, thêm lượt" (tắt tới khi có trang quảng cáo) / "Nâng Pro" / ô "Đã có khóa Pro".
- Máy chủ ở `server-cong-cong/` (chưa triển khai). Đã thử trong trình duyệt với máy chủ chạy cục bộ: 2 lượt viết kịch bản xong, lượt thứ ba hiện hộp hết lượt.
- 21/12 20h25 thử từ Chrome thật (máy bàn, trang example.com): gọi thẳng API Openverse và Commons đều 200; tải ảnh gốc, ảnh nhỏ live.staticflickr.com và ảnh thu nhỏ Commons đều 200 (có CORS), nên "Máy tự tìm" chạy được trong trình duyệt người dùng kể cả khi chưa có máy chủ. Máy chủ vẫn giữ để đệm kết quả và đổi nguồn khi Openverse chặn.

## Hậu kỳ giọng (bước 2 dây chuyền giọng, 21/12/2026 tối)
- `hau-ky-giong.ts`: `hauKyGiong(cacCau, { tanSo })` cắt lặng đầu cuối từng câu, cân độ to từng câu về mức giữa (±6 dB), chỉnh tốc độ không đổi cao độ (WSOLA) khi ngoài 150–190 tiếng/phút, chèn lặng 0,45 giây giữa câu, 0,9 giây giữa đoạn, cân cả bài về −16 LUFS, giới hạn đỉnh mềm; trả PCM và mốc từng câu. Dùng cho máy đọc từng câu (VieNeu, Piper, máy chủ); Gemini đọc một lượt nên chưa dùng.
- Thử trên 18 giây giọng phim San Francisco (một câu giảm 6 dB): ba câu ra −15,7/−16,0/−16,0 LUFS, cả bài −16,0 (ffmpeg ebur128 đo −16,5), đỉnh 0,83.

## Giọng trên máy (bản máy tính, 21/12/2026 22h40)
- `giong-may.ts`: hỏi trạng thái, cài, đọc qua cầu nối `ntsTram`; `chiaPhuDe` cắt câu dài thành dòng phụ đề ngắn theo số tiếng. Thẻ Dựng tự động có khung "Giọng đọc": có khóa Gemini thì dùng Gemini; bản máy tính chưa cài thì nút "Cài giọng đọc trên máy" (thanh tiến độ); đã cài thì chọn Thanh Bình / Quỳnh Anh (giống kiểu giọng phim của mình nhưng khác giọng; Thiện Minh, Ngọc Linh để riêng cho phim hai kênh) và đọc offline. Lõi: `nts-desktop/tram/giong-may.ts`, ghi chú ở `giong-cong-cong/README.md`.

## Giọng nhẹ trong trình duyệt (22/12/2026 21h)
- `giong-trinh-duyet.ts`: Piper vi_VN vais1000 (MIT, dữ liệu VAIS-1000 CC BY 4.0) chạy bằng onnxruntime-web; đổi chữ ra âm bằng piper_phonemize WASM (có espeak-ng GPL-3.0, tải riêng, ghi giấy phép và nguồn trên màn hình). Lần đầu tải khoảng 80–90 MB, lưu Cache Storage. Thẻ Dựng tự động: không có khóa Gemini và chưa có giọng trên máy thì ô "Giọng nhẹ" bật sẵn.
- Thử trong Chromium không giao diện (tệp chạy, mô hình phục vụ tại chỗ): 3 câu ra 10 giây tiếng, mốc câu, lặng 0,45/0,9 giây đúng.
