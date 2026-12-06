// Vẽ từng khung của bản đồ động rồi mã hóa thành MP4 ngay trong trình duyệt (WebCodecs qua mediabunny).
// Mã riêng của Nguyen Toan Studio (NTS Dựng Phim).

export interface MauBanDo {
  W: number;
  H: number;
  FPS: number;
  DUR: number;
  ve: (c2d: OffscreenCanvasRenderingContext2D, t: number) => void;
}

export interface TienDoXuat {
  khung: number;
  tong: number;
}

/** Trả về tệp MP4 của cả đoạn bản đồ. */
export async function xuatPhimBanDo(
  mau: MauBanDo,
  tenTep: string,
  baoTienDo?: (td: TienDoXuat) => void,
  signal?: AbortSignal,
): Promise<File> {
  const mb = await import("mediabunny");
  const format = new mb.Mp4OutputFormat();
  const codec = await mb.getFirstEncodableVideoCodec(format.getSupportedVideoCodecs(), { width: mau.W, height: mau.H });
  if (!codec) throw new Error("Trình duyệt này không mã hóa được video. Hãy dùng Chrome hoặc Edge bản mới.");
  const canvas = new OffscreenCanvas(mau.W, mau.H);
  const c2d = canvas.getContext("2d");
  if (!c2d) throw new Error("Không tạo được khung vẽ.");
  const target = new mb.BufferTarget();
  const output = new mb.Output({ format, target });
  const source = new mb.CanvasSource(canvas, { codec, bitrate: mb.QUALITY_HIGH, keyFrameInterval: 2 });
  output.addVideoTrack(source, { frameRate: mau.FPS });
  await output.start();
  const tong = Math.round(mau.DUR * mau.FPS);
  for (let i = 0; i < tong; i++) {
    if (signal?.aborted) {
      await output.cancel();
      throw new DOMException("Đã dừng", "AbortError");
    }
    mau.ve(c2d, i / mau.FPS);
    await source.add(i / mau.FPS, 1 / mau.FPS);
    if (i % 5 === 0) {
      baoTienDo?.({ khung: i, tong });
      // nhường cho giao diện cập nhật thanh tiến độ
      await new Promise((r) => setTimeout(r, 0));
    }
  }
  await output.finalize();
  const buf = target.buffer;
  if (!buf) throw new Error("Mã hóa xong nhưng không có dữ liệu.");
  baoTienDo?.({ khung: tong, tong });
  return new File([buf], tenTep, { type: "video/mp4" });
}
