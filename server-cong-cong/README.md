# nts-cong-cong (máy chủ bản công cộng, 21/12/2026)

- `GET /luot?may=&pro=`: lượt AI còn hôm nay (miễn phí + thưởng − đã dùng; trần theo IP).
- `POST /kich-ban {may, chuDe, phut, khung, pro?}`: AI viết kịch bản (Claude trước, chạm trần tiền tháng thì Gemini). Không Pro: tối đa 3 phút. 429 `het-luot` kèm lượt; 422 `tu-choi` khi chủ đề không phù hợp.
- `POST /thuong {may, phieu}`: nhận một lượt thưởng bằng phiếu ký HMAC do trang xem quảng cáo cấp (mỗi phiếu một lần, trần mỗi ngày). Chưa có `THUONG_BI_MAT` thì trả 501 và nút trong app tắt.
- `GET /openverse?q=&n=&doc=1`: tìm ảnh Openverse (chỉ CC0, PDM, CC BY, CC BY-SA), giữ đúng dạng kết quả Openverse, lưu đệm 6 giờ.
- Không lưu chủ đề, kịch bản. KV chỉ giữ số đếm (hết hạn 2 ngày), tiền đã tiêu theo tháng, khóa Pro băm.
- Thử: `node /tmp/thu-worker/thu.mjs` (KV, API giả); thử với app: chạy `chay.mjs` (cổng 8787) rồi đặt localStorage `nts-may-chu`.
- Khóa Pro: `pro:<sha256 12 byte của khóa>` = `{"het":"2027-12-31","email":"..."}` (cấp tay khi chưa có trang thu tiền).
