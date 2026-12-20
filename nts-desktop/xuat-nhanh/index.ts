// Xuất nhanh bằng ffmpeg cho thư mục tự xuất (hang-dung) của NTS Dựng Phim (0.10.3). Mã riêng Nguyen Toan Studio.
// Gọi từ apps/desktop/src/main/watch/editor-handlers.ts trước khi mở dự án trong trình dựng: dự án đơn giản (như tệp
// bảng dựng của xưởng) thì dựng thẳng bằng ffmpeg trong phần lõi; dự án khác trả null để app xuất theo cách cũ.
import fs from "node:fs";
import path from "node:path";
import { resolveFfmpegPath } from "../sidecar/ffmpeg-path";
import { donPhanCu, kiemTra, xuatNhanh, type PhongChu } from "./loi";
import interRegular from "./phong/Inter-Regular.ttf";
import interBold from "./phong/Inter-Bold.ttf";

export interface ThuXuatNhanhVao {
  tepDuAn: string;
  thuMucRa: string;
  signal?: AbortSignal;
  khiTienDo?: (f: number) => void;
}

function phong(): PhongChu[] {
  return [
    { ten: "Inter-Regular.ttf", duLieu: Buffer.from(interRegular, "base64") },
    { ten: "Inter-Bold.ttf", duLieu: Buffer.from(interBold, "base64") },
  ];
}

/** Trả đường dẫn phim đã xuất, hoặc null khi dự án cần xuất qua trình dựng. Lỗi khi dựng thì ném lỗi (tệp vào failed). */
export async function thuXuatNhanh(v: ThuXuatNhanhVao): Promise<string | null> {
  let duLieu: unknown;
  try {
    duLieu = JSON.parse((await fs.promises.readFile(v.tepDuAn, "utf8")).replace(/^﻿/, ""));
  } catch {
    return null; // không phải JSON (dự án đóng gói kiểu khác): để trình dựng mở
  }
  const kt = kiemTra(duLieu);
  const ten = path.basename(v.tepDuAn).replace(/\.(oreel|openreel)$/i, "");
  if (!kt.duoc) {
    console.log(`[nts-xuat-nhanh] ${ten}: xuất qua trình dựng vì ${kt.lyDo}`);
    try {
      await fs.promises.mkdir(v.thuMucRa, { recursive: true });
      await fs.promises.writeFile(path.join(v.thuMucRa, `${ten}.tien-do.txt`),
        `NTS Dựng Phim\nPhim: ${ten}\nKhông xuất nhanh được (${kt.lyDo}); app xuất theo cách cũ qua trình dựng, chậm hơn.\n`, "utf8");
    } catch {
      // bỏ qua
    }
    return null;
  }
  const daDon = await donPhanCu(v.thuMucRa);
  if (daDon.length) console.log(`[nts-xuat-nhanh] đã xóa thư mục phần đã lấy hoặc cũ: ${daDon.join(", ")}`);
  console.log(`[nts-xuat-nhanh] ${ten}: xuất nhanh ${kt.ke.tongKhung} khung, ${kt.ke.manh.length} mảnh`);
  const kq = await xuatNhanh({
    ffmpeg: resolveFfmpegPath(),
    ke: kt.ke,
    thuMucRa: v.thuMucRa,
    tenRa: ten,
    phong: phong(),
    signal: v.signal,
    khiTienDo: v.khiTienDo,
    ghiNhatKy: (d) => console.log(`[nts-xuat-nhanh] ${d}`),
  });
  return kq.tepRa;
}
