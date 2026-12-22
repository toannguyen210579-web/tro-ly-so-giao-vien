// Bản thử của app bản công cộng (tên "NTS Dựng Phim Thử", cài song song với app đang dựng phim của xưởng).
// ap_dung.py ghi đè tệp này thành true khi đóng gói bản thử (biến môi trường NTS_BAN_THU=1).
// Bản thử: kho, thư mục việc nằm trong thư mục dữ liệu riêng của app, không chạy vòng nhận việc của xưởng,
// không tự cập nhật, không theo dõi hang-dung trên ổ D, nên không tranh việc với app thật.
export const BAN_THU: boolean = false;
