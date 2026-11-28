# Sea Patrol (Tàu tuần tra) — bản Unity 0.1 (28/11/2026)

Unity 6000.0.17f1, Built-in Render Pipeline. Cảnh chỉ có một đối tượng `TroChoi`; mọi thứ dựng bằng mã lúc chạy.

## Đóng gói
- Máy có Unity: mở thư mục này, menu **TauTuanTra → Dung WebGL** (hoặc Dung Windows).
- GitHub (GameCI): `K=<THANHCO_KEY> bash tautuantra/ma_hoa.sh <thư mục này>` tạo `tautuantra/nguon.enc`, đẩy cùng `.github/workflows/tau_dong_goi.yml` lên nhánh `tau-tuan-tra-unity` của kho tro-ly-so-giao-vien. Cần 4 bí mật: THANHCO_KEY, UNITY_LICENSE, UNITY_EMAIL, UNITY_PASSWORD (dùng chung với Gióng Phá Thành). Kết quả: nhánh `tau-tuan-tra-ket-qua` (dong_goi/trang_thai.txt), bản dựng ở `tau-tuan-tra-ban-dung`.
- Dịch thử khi chưa có Unity: `bash kiemtra/bd.sh runtime` rồi `bash kiemtra/bd.sh editor` (bộ giả lập API trong kiemtra/, cần dotnet-sdk-8.0).

## Tệp
- `Assets/TauTuanTra/Resources/MoHinh/patrol.fbx`: xuất từ `dung_tau.py` (Blender bpy). Mã tự xoay mô hình cho mũi tàu về +Z, cột lên +Y, đúng dài, sơn lại theo tên vật liệu (Hull, Deck, Super, Glass, Metal, Gun, Black, Raft, Tube, Light).
- `Resources/SonThan/than_07|21|99|88.png`, `boong.png`: sơn thân vẽ bằng `ve_son_than.py` (UV thân hai mạn, v = độ cao / 3,6 m).
- Shader: `Bien` (4 sóng Gerstner, bọt đỉnh sóng, sóng ngắn mờ dần theo khoảng cách), `BeMat` (vật liệu chung, vẽ hàng loạt), `PhatSang` (vệt đạn), `Hat` (khói, lửa, bọt).
- Mã: `Song` (sóng dùng chung C# và shader), `Bien` (lưới biển theo camera), `Dao` (7 đảo, cây dừa vẽ hàng loạt, hàm Cao), `Tau` (chạy, nổi theo sóng 4 điểm, đâm đảo, chìm), `BeNgam` (bệ súng không phụ thuộc trục), `TauTa` (người chơi: pháo mũi tự nhắm, 8 ống tên lửa, pháo 6 nòng tự bắn tên lửa địch, mồi bẫy, máy tự lái), `TauDich` (xuồng 18 m, tàu tuần tra 26 m, khu trục 60 m), `TenLua`, `Dan`, `HieuUng`, `AmThanh` (âm thanh tự tạo), `CameraTau`, `TroChoi` (màn hình đầu, 5 đợt, thắng thua, điểm, bảng đồng hồ OnGUI).

## Phím
W/S ga, A/D lái, Space hoặc chuột trái bắn, Q/E tên lửa, Z mồi bẫy, Shift tăng tốc, C đổi camera, giữ chuột phải xoay camera, lăn chuột gần xa, Esc tạm dừng, R chơi lại.

## Chưa làm
- Chưa chạy thử trong Unity (chưa có giấy phép): cần kiểm tra hướng mô hình sau khi nhập, màu nước, độ khó.
- Giao diện 21 thứ tiếng (đang tiếng Anh), điều khiển chạm, SDK cổng game, vệt nước sau đuôi dạng dải, nhà, ụ pháo trên đảo, máy bay địch.
