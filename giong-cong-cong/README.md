# Giọng đọc cho NTS Dựng Phim bản công cộng (21/12/2026)

- `bo-de-50-cau.json`: 50 câu khó (số, ngày, tiền, viết tắt, tên nước ngoài, tiếng Anh xen, từ khó, ngữ điệu); trường `doc` là chữ đã chuẩn hóa bằng `nts/tu-dong/chuan-hoa.ts`.
- `thi_giong.py`: thi mô hình (VieNeu, ZeroTTS, KorvaTTS, Piper), đo tốc độ, khoảng lặng, Whisper chấm sai chữ. Chạy trên Colab/Kaggle: `THI_HE=vieneu,piper python thi_giong.py` (đặt `bo_de.json` cạnh). Có tiếp tục từ kết quả cũ, `THI_HAN` giây mỗi câu.
- `lam_trang_nghe.py`: dựng trang nghe mù từ kết quả.
- `doc_tung_cau.py`: dây chuyền đọc từng câu: VieNeu → soát nhịp, lặng, máy nghe (`--nghe`, ngưỡng `NGUONG_SAI` mặc định 0,3) → đọc lại tối đa 3 lần (nhiệt độ 0,8/0,6/0,95) → cân độ to từng câu, lặng 0,45/0,9 giây, −16 LUFS. Vào JSON `{"giong", "cau":[{"text","doc","hetDoan"}]}`, ra `.wav` + `.json` mốc từng câu.

Kết quả thi 21/12 (CER máy nghe, so với chữ đã chuẩn hóa): Korva Bảo Kim 6,2% (dữ liệu luyện phi thương mại, không dùng), ZeroTTS Mai Chi 7,4% (chậm 8,6 lần thời gian nghe trên CPU 2 lõi), Korva Khánh Vy 7,6%, VieNeu Thiện Minh 8,6% (Apache-2.0, chậm 1,4 lần), VieNeu Ngọc Linh 10,8% (một câu máy nghe hỏng), Piper 13,6% (nhanh 8 lần).
Thử dây chuyền 21/12 21h45 (Colab, VieNeu Ngọc Linh, 12 câu khó): 11 câu đạt lần đầu, 1 câu đọc lại, sai chữ trung bình khoảng 5%, 61,3 giây tiếng, −16,3 LUFS (ffmpeg), chạy khoảng 96 giây kể cả máy nghe trên GPU.
