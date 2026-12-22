# Giọng đọc cho NTS Dựng Phim bản công cộng (21/12/2026)

- `bo-de-50-cau.json`: 50 câu khó (số, ngày, tiền, viết tắt, tên nước ngoài, tiếng Anh xen, từ khó, ngữ điệu); trường `doc` là chữ đã chuẩn hóa bằng `nts/tu-dong/chuan-hoa.ts`.
- `thi_giong.py`: thi mô hình (VieNeu, ZeroTTS, KorvaTTS, Piper), đo tốc độ, khoảng lặng, Whisper chấm sai chữ. Chạy trên Colab/Kaggle: `THI_HE=vieneu,piper python thi_giong.py` (đặt `bo_de.json` cạnh). Có tiếp tục từ kết quả cũ, `THI_HAN` giây mỗi câu.
- `lam_trang_nghe.py`: dựng trang nghe mù từ kết quả.
- `doc_tung_cau.py`: dây chuyền đọc từng câu: VieNeu → soát nhịp, lặng, máy nghe (`--nghe`, ngưỡng `NGUONG_SAI` mặc định 0,3) → đọc lại tối đa 3 lần (nhiệt độ 0,8/0,6/0,95) → cân độ to từng câu, lặng 0,45/0,9 giây, −16 LUFS. Vào JSON `{"giong", "cau":[{"text","doc","hetDoan"}]}`, ra `.wav` + `.json` mốc từng câu.

Kết quả thi 21/12 (CER máy nghe, so với chữ đã chuẩn hóa): Korva Bảo Kim 6,2% (dữ liệu luyện phi thương mại, không dùng), ZeroTTS Mai Chi 7,4% (chậm 8,6 lần thời gian nghe trên CPU 2 lõi), Korva Khánh Vy 7,6%, VieNeu Thiện Minh 8,6% (Apache-2.0, chậm 1,4 lần), VieNeu Ngọc Linh 10,8% (một câu máy nghe hỏng), Piper 13,6% (nhanh 8 lần).
Thử dây chuyền 21/12 21h45 (Colab, VieNeu Ngọc Linh, 12 câu khó): 11 câu đạt lần đầu, 1 câu đọc lại, sai chữ trung bình khoảng 5%, 61,3 giây tiếng, −16,3 LUFS (ffmpeg), chạy khoảng 96 giây kể cả máy nghe trên GPU.

## Giọng trên máy trong bản máy tính (21/12/2026 22h40)
- Lõi: `nts-desktop/tram/giong-may.ts` (kênh `nts-tram:giong-may-trang-thai|cai|doc`); mã chạy là bản chép `nts-desktop/tram/py/doc_tung_cau.py` (sửa ở đây thì chép sang đó).
- Cài lần đầu vào thư mục dữ liệu app `giong-may/`: Python dựng sẵn python-build-standalone 20261026 (CPython 3.12.16, bản stripped; không có thì hỏi bản mới nhất trên GitHub), giải nén bằng `tar` (Windows 10 trở lên có sẵn), `pip install` gói tối thiểu + `vieneu==3.9.0 --no-deps` (không kéo gradio, librosa, torch), thử đọc một câu để tải mô hình vào `giong-may/hf`. Đọc sau đó chạy offline (`HF_HUB_OFFLINE=1`).
- Thử trên máy làm việc Linux: tải Python, giải nén, cài gói đạt (Python + gói khoảng 355 MB); bước tải mô hình không thử được vì máy làm việc chặn Hugging Face (máy người dùng không bị). Đường đọc đã thử với mô hình giả: tiến độ từng câu, lặng 0,45/0,9 giây, mốc câu, trả WAV đúng.

## Dùng cho phim kênh lịch sử (anh dặn 22/12/2026 20h53: "để cho phim sắp tới sử dụng giọng đó luôn")
- Từ phim Đinh Bộ Lĩnh (đăng 25/12), bản Việt đọc bằng dây chuyền này: VieNeu Thiện Minh + Ngọc Linh như đã chốt 8/12 (mỗi câu ghi `"giong"` theo chương), chữ đã chuẩn hóa ở trường `doc`, chạy `--nghe` để máy nghe soát và đọc lại câu hỏng, ra WAV −16 LUFS + mốc từng câu.
- Giọng tách bạch (anh dặn 22/12/2026 21h01: "Giọng phải khác", "chọn giọng tương tự giọng của mình nhưng không cùng giọng"): Thiện Minh, Ngọc Linh chỉ dùng cho phim hai kênh lịch sử; app bản công cộng dùng Thanh Bình (nam Bắc, kể chuyện) + Quỳnh Anh (nữ Bắc, đọc truyện) cùng mô hình VieNeu.
- Chạy trên Colab (đã làm 21/12): tải `doc_tung_cau.py` + tệp việc vào bảng Tệp, `python doc_tung_cau.py viec.json ra --nghe`, tải zip về Downloads. Việc `giong` của app 0.10.13 chưa có dây chuyền này (cần bản 0.10.14 trở lên).
