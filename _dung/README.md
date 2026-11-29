# Mã trang web trolysogiaovien.com (Cloudflare Pages, đưa lên bằng tệp zip)

- Thư mục gốc của nhánh này là đúng bộ tệp đưa lên Pages (bỏ thư mục `_dung/` khi nén).
- `_dung/dung_tien_ich.py <thư mục>`: dựng lại các trang /tien-ich/ (công cụ giấy tờ của app TouchDone / Tiện ích số Một chạm).
- `_dung/khoi_phuc_email.py`: gỡ phần Cloudflare tự che email khi tải trang về từ mạng.
- Thư viện chạy trên trình duyệt đặt ở /tien-ich/thu-vien/: jsPDF 2, JSZip 3, Tesseract.js 5 (dữ liệu tiếng Việt tessdata_fast), MediaPipe Selfie Segmentation.
- Đóng gói: `zip -qr -9 ../site.zip . -x '_dung/*' '.git/*'` rồi người dùng tải lên Workers & Pages › trolysogiaovien › Create deployment.
