// Bản công cộng — phía giao diện của "giọng đọc trên máy" (chỉ bản máy tính có): cài một lần, đọc offline bằng VieNeu.
// Phần lõi ở nts-desktop/tram/giong-may.ts. Mã riêng của Nguyen Toan Studio (NTS Dựng Phim).

import { cauNoi, goiTram } from "../tram-ai";
import { soTieng, tachCau, type Cau } from "../giong-viet";
import { chuanHoa, tuDienRieng } from "./chuan-hoa";

export interface TrangThaiGiongMay {
  sanSang: boolean;
  dangLam: boolean;
  buoc: string;
  phanTram: number;
  loi: string;
}

export const coGiongMay = (): boolean => cauNoi() !== null;

export async function trangThaiGiongMay(): Promise<TrangThaiGiongMay | null> {
  if (!coGiongMay()) return null;
  try {
    return await goiTram<TrangThaiGiongMay>("giong-may-trang-thai");
  } catch {
    return null; // bản máy tính cũ chưa có kênh này
  }
}

export const caiGiongMay = () => goiTram<TrangThaiGiongMay>("giong-may-cai");

/** Giọng của bản công cộng: cùng kiểu với giọng phim của mình (nam Bắc kể chuyện, nữ Bắc đọc truyện)
 *  nhưng KHÁC giọng: Thiện Minh, Ngọc Linh để riêng cho phim hai kênh lịch sử (anh dặn 22/12/2026 21h01). */
export const GIONG_MAY = ["Thanh Bình", "Quỳnh Anh"] as const;

/** Chia một câu dài thành các dòng phụ đề ngắn, thời gian chia theo số tiếng. */
export function chiaPhuDe(text: string, bd: number, kt: number, toiDa = 12): Cau[] {
  const tu = text.split(/\s+/).filter(Boolean);
  if (tu.length <= toiDa) return [{ text, bd, kt }];
  // ngắt ở dấu phẩy trước, cụm còn dài thì cắt theo số từ
  const cum: string[] = [];
  for (const p of text.split(/(?<=[,;:])\s+/)) {
    const w = p.split(/\s+/).filter(Boolean);
    for (let i = 0; i < w.length; i += toiDa) cum.push(w.slice(i, i + toiDa).join(" "));
  }
  const tong = cum.reduce((a, c) => a + Math.max(1, soTieng(c)), 0);
  const ra: Cau[] = [];
  let t = bd;
  for (const c of cum) {
    const d = ((kt - bd) * Math.max(1, soTieng(c))) / tong;
    ra.push({ text: c, bd: t, kt: t + d });
    t += d;
  }
  return ra;
}

/**
 * Đọc lời các cảnh bằng giọng trên máy. Trả về như taoGiongViet: tệp WAV, phụ đề ngắn, mốc từng câu
 * (đúng thứ tự tachCau của từng cảnh, để thoiGianCanh chia cảnh).
 */
export async function docGiongMay(
  loiCanh: string[],
  giong: string,
): Promise<{ wav: Blob; thoiLuong: number; cau: Cau[]; cauCau: Cau[]; nghiHong: number }> {
  const rieng = tuDienRieng();
  const cau = loiCanh.flatMap((loi) => {
    const ds = tachCau(loi);
    return ds.map((text, i) => ({ text, doc: chuanHoa(text, rieng), hetDoan: i === ds.length - 1 }));
  });
  const kq = await goiTram<{ wav: ArrayBuffer; giay: number; cau: Array<{ text: string; bd: number; kt: number; nghiHong: string[] }> }>(
    "giong-may-doc",
    { cau, giong },
  );
  const cauCau = kq.cau.map((c) => ({ text: c.text, bd: c.bd, kt: c.kt }));
  return {
    wav: new Blob([kq.wav], { type: "audio/wav" }),
    thoiLuong: kq.giay,
    cauCau,
    cau: cauCau.flatMap((c) => chiaPhuDe(c.text, c.bd, c.kt)),
    nghiHong: kq.cau.filter((c) => c.nghiHong.length).length,
  };
}
