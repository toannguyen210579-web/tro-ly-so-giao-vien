// Bản công cộng — lõi "Dựng tự động": từ kịch bản đã chia cảnh, chọn hình cho từng cảnh,
// dựng mỗi cảnh thành một đoạn video ảnh chuyển động (Ken Burns) có ghi công nguồn ngay trên hình,
// thêm tấm tên phim, tên chương, tấm cuối tên kênh. Phần đưa vào dòng thời gian nằm ở DungTuDongPanel.tsx.
// Mã riêng của Nguyen Toan Studio (NTS Dựng Phim), không thuộc OpenReel.

import { xuatPhimBanDo } from "../ban-do/xuat-phim";
import { soanKichBan, type Canh } from "../phim-de-tai";
import { chiaCanhTho, lamKyBangGemini, tuKhoaTho, bacTuKhoa, tuKhoaTim, type CanhTuDong, type KichBanTuDong } from "./kich-ban";
import { timAnh, type KhoaNguon, type TuLieu } from "./nguon-hinh";
import type { MauKenh } from "./mau-kenh";
import { vietKichBanMayChu } from "./may-chu";

export type CheDoHinh = MauKenh["nguonHinh"];

/** Chữ dài nhiều dòng hoặc trên khoảng 300 ký tự thì coi là kịch bản dán vào; ngắn là một dòng chủ đề. */
export function laKichBanDan(s: string): boolean {
  const t = s.trim();
  return t.length > 300 || t.split(/\n\s*\n/).length >= 3;
}

/** Một dòng chủ đề: AI viết cả kịch bản (lời đọc chia cảnh, từ khóa tìm hình). Kịch bản dán vào: giữ nguyên lời. */
export async function lapKichBan(
  vao: string,
  phut: number,
  khung: "ngang" | "doc",
  khoaGemini: string,
  signal?: AbortSignal,
): Promise<KichBanTuDong> {
  if (laKichBanDan(vao)) {
    const kb = chiaCanhTho(vao);
    if (!kb.canh.length) throw new Error("Không tách được cảnh nào từ kịch bản.");
    if (!khoaGemini.trim()) return kb;
    try {
      return await lamKyBangGemini(khoaGemini, kb, signal);
    } catch (e) {
      if ((e as Error).name === "AbortError") throw e;
      return kb; // AI lỗi thì vẫn dựng được bằng từ khóa thô
    }
  }
  // không có khóa riêng: AI của studio viết (có hạn lượt mỗi ngày, hết lượt thì HetLuot)
  if (!khoaGemini.trim()) return vietKichBanMayChu(vao.trim(), phut, khung, signal);
  const k = await soanKichBan(khoaGemini, vao.trim(), phut, khung, signal);
  return {
    tieuDe: k.tieuDe,
    nguon: "de-tai",
    canh: k.canh.map((c) => ({
      loi: c.loi,
      tuKhoa: c.tuKhoa,
      tuKhoaViet: tuKhoaTho(c.loi),
      loai: c.loai,
      uocGiay: 0,
    })),
  };
}

/** Đổi cảnh tự động sang kiểu cảnh của phim-de-tai để dùng chung hàm tính thời lượng theo giọng. */
export function sangCanh(c: CanhTuDong): Canh {
  return { loi: c.loi, tuKhoa: c.tuKhoa, loai: c.loai, moTa: "" };
}

/**
 * Chọn hình cho từng cảnh.
 * - "cua-toi": chỉ dùng ảnh người dùng đưa, xoay vòng nếu ít ảnh hơn số cảnh.
 * - "tron": ảnh người dùng xếp vào các cảnh đầu theo thứ tự, cảnh còn lại máy tự tìm.
 * - "tu-dong": máy tự tìm ở các kho hợp pháp; mỗi hình chỉ dùng một lần trong phim.
 * Trả về cả danh sách ứng viên mỗi cảnh để người dùng bấm "Đổi hình".
 */
export async function chonHinh(
  canh: CanhTuDong[],
  cheDo: CheDoHinh,
  cuaToi: TuLieu[],
  khoa: KhoaNguon,
  doc: boolean,
  signal?: AbortSignal,
  bao?: (s: string) => void,
): Promise<{ chon: Array<TuLieu | null>; ungVien: TuLieu[][] }> {
  const chon: Array<TuLieu | null> = canh.map(() => null);
  const ungVien: TuLieu[][] = canh.map(() => []);
  if (cheDo === "cua-toi") {
    if (!cuaToi.length) throw new Error("Chưa chọn ảnh nào. Bấm \"Thêm ảnh của tôi\" hoặc đổi sang \"Máy tự tìm\".");
    canh.forEach((_, i) => {
      chon[i] = cuaToi[i % cuaToi.length];
      ungVien[i] = cuaToi;
    });
    return { chon, ungVien };
  }
  const daDung = new Set<string>();
  let k = 0;
  if (cheDo === "tron") {
    for (; k < Math.min(cuaToi.length, canh.length); k++) {
      chon[k] = cuaToi[k];
      ungVien[k] = cuaToi;
    }
  }
  // tìm theo từ khóa; nhiều cảnh trùng từ khóa thì dùng chung kết quả, lấy hình kế tiếp chưa dùng
  const daTim = new Map<string, TuLieu[]>();
  for (let i = k; i < canh.length; i++) {
    if (signal?.aborted) throw new DOMException("Đã dừng", "AbortError");
    const q = tuKhoaTim(canh[i]);
    bao?.(`Đang tìm hình cảnh ${i + 1}/${canh.length} (${q})…`);
    let ds = daTim.get(q);
    if (!ds) {
      // có từ khóa tiếng Anh (AI viết) thì thử trước; không ra gì thì lần lượt các bậc từ khóa tiếng Việt
      ds = [];
      for (const tk of [...new Set([...(canh[i].tuKhoa ? [canh[i].tuKhoa] : []), ...bacTuKhoa(canh[i].loi)])]) {
        ds = await timAnh(tk, khoa, doc, signal).catch(() => [] as TuLieu[]);
        if (ds.length) break;
      }
      daTim.set(q, ds);
    }
    ungVien[i] = ds;
    const moi = ds.find((t) => !daDung.has(t.url));
    if (moi) {
      chon[i] = moi;
      daDung.add(moi.url);
    }
  }
  // cảnh vẫn trống: mượn hình chưa dùng của cảnh khác trong cùng phim (cùng đề tài), hơn là để tấm tối
  const conLai = ungVien.flat().filter((t, i, a) => !t.cuaNguoiDung && !daDung.has(t.url) && a.findIndex((x) => x.url === t.url) === i);
  for (let i = k; i < canh.length; i++) {
    const t = chon[i] ? undefined : conLai.shift();
    if (t) {
      chon[i] = t;
      ungVien[i] = [t, ...conLai];
      daDung.add(t.url);
    }
  }
  return { chon, ungVien };
}

/** Tải hình về thành ảnh vẽ được. Kho nào chặn tải bản lớn (CORS) thì dùng ảnh nhỏ. */
export async function taiHinh(t: TuLieu, signal?: AbortSignal): Promise<ImageBitmap> {
  const thu = [t.url, t.anhNho].filter((x, i, a) => x && a.indexOf(x) === i);
  let loi = "";
  for (const u of thu) {
    try {
      const r = await fetch(u, { signal });
      if (!r.ok) throw new Error(`lỗi ${r.status}`);
      const b = await r.blob();
      return await createImageBitmap(b);
    } catch (e) {
      if ((e as Error).name === "AbortError") throw e;
      loi = (e as Error).message;
    }
  }
  throw new Error(`Không tải được hình (${t.nguon}): ${loi}`);
}

// ---------- vẽ khung ----------

/** Phủ kín khung theo kiểu "cover", phóng chậm từ 1,0 lên khoảng 1,08 và trượt nhẹ theo hướng. */
export function veKenBurns(
  c2d: OffscreenCanvasRenderingContext2D,
  bmp: ImageBitmap,
  W: number,
  H: number,
  tiLe: number,
  huong: number,
): void {
  const phuKin = Math.max(W / bmp.width, H / bmp.height);
  // ảnh dọc trong khung ngang (hoặc ngược lại) bị cắt quá nhiều: vẽ nền mờ rồi đặt ảnh vừa khung ở giữa
  const vua = Math.min(W / bmp.width, H / bmp.height);
  const catNhieu = vua / phuKin < 0.6;
  const zoom = 1 + 0.08 * tiLe;
  const lechX = [0.04, -0.04, 0, 0][huong % 4] * tiLe;
  const lechY = [0, 0, 0.04, -0.04][huong % 4] * tiLe;
  c2d.fillStyle = "#000";
  c2d.fillRect(0, 0, W, H);
  if (catNhieu) {
    const s0 = phuKin * 1.1;
    c2d.save();
    c2d.filter = "blur(28px) brightness(0.55)";
    c2d.drawImage(bmp, (W - bmp.width * s0) / 2, (H - bmp.height * s0) / 2, bmp.width * s0, bmp.height * s0);
    c2d.restore();
    const s = vua * (0.96 + 0.06 * tiLe);
    c2d.drawImage(bmp, (W - bmp.width * s) / 2, (H - bmp.height * s) / 2, bmp.width * s, bmp.height * s);
    return;
  }
  const s = phuKin * zoom;
  const w = bmp.width * s;
  const h = bmp.height * s;
  c2d.drawImage(bmp, (W - w) / 2 + lechX * W, (H - h) / 2 + lechY * H, w, h);
}

function chuNhieuDong(c2d: OffscreenCanvasRenderingContext2D, chu: string, toiDa: number): string[] {
  const tu = chu.split(/\s+/);
  const dong: string[] = [];
  let cur = "";
  for (const w of tu) {
    const thu = cur ? `${cur} ${w}` : w;
    if (c2d.measureText(thu).width <= toiDa) cur = thu;
    else {
      if (cur) dong.push(cur);
      cur = w;
    }
  }
  if (cur) dong.push(cur);
  return dong;
}

/** Ghi công nhỏ ở góc dưới bên trái (bắt buộc với ảnh CC BY, CC BY-SA). */
export function veGhiCong(c2d: OffscreenCanvasRenderingContext2D, W: number, H: number, chu: string): void {
  if (!chu) return;
  const co = Math.round(Math.min(W, H) * 0.022);
  c2d.save();
  c2d.font = `500 ${co}px Montserrat, Inter, sans-serif`;
  const w = Math.min(c2d.measureText(chu).width, W * 0.9);
  const x = Math.round(W * 0.025);
  const y = Math.round(H - H * 0.03);
  c2d.fillStyle = "rgba(0,0,0,0.5)";
  c2d.fillRect(x - co * 0.4, y - co * 1.2, w + co * 0.8, co * 1.6);
  c2d.fillStyle = "rgba(255,255,255,0.9)";
  c2d.textBaseline = "alphabetic";
  c2d.fillText(chu, x, y - co * 0.1, W * 0.9);
  c2d.restore();
}

/** Tấm chữ trên nền tối (tên phim, cảnh thiếu hình, tấm cuối tên kênh). */
export function veTamChu(
  c2d: OffscreenCanvasRenderingContext2D,
  W: number,
  H: number,
  dongNho: string,
  dongLon: string,
  mau: string,
  tiLe: number,
): void {
  const g = c2d.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, "#14110d");
  g.addColorStop(0.5, "#2a2218");
  g.addColorStop(1, "#14110d");
  c2d.fillStyle = g;
  c2d.fillRect(0, 0, W, H);
  c2d.globalAlpha = Math.min(1, tiLe * 4);
  c2d.textAlign = "center";
  const coNho = Math.round(Math.min(W, H) * 0.035);
  const coLon = Math.round(Math.min(W, H) * (W > H ? 0.075 : 0.085));
  c2d.font = `600 ${coNho}px Montserrat, Inter, sans-serif`;
  c2d.fillStyle = mau;
  const cy = H * 0.45;
  if (dongNho) c2d.fillText(dongNho.toUpperCase(), W / 2, cy - coLon * 0.9);
  c2d.font = `800 ${coLon}px Montserrat, Inter, sans-serif`;
  c2d.fillStyle = "#ffffff";
  const dong = chuNhieuDong(c2d, dongLon, W * 0.86).slice(0, 3);
  dong.forEach((d, i) => c2d.fillText(d, W / 2, cy + coLon * 0.4 + i * coLon * 1.15));
  c2d.globalAlpha = 1;
  c2d.textAlign = "start";
}

// ---------- dựng đoạn ----------

export interface DoanCanh {
  file: File;
  dai: number;
  /** Ghi công đã vẽ trên hình (để gom vào mô tả phim). */
  tuLieu: TuLieu | null;
}

/** Một cảnh thành một đoạn MP4: ảnh chuyển động + ghi công; không có hình thì tấm chữ với lời cảnh. */
export async function dungDoanCanh(
  so: number,
  t: TuLieu | null,
  bmp: ImageBitmap | null,
  canh: CanhTuDong,
  W: number,
  H: number,
  dai: number,
  mau: MauKenh,
  signal?: AbortSignal,
): Promise<DoanCanh> {
  const ghiCong = t && !t.cuaNguoiDung && mau.chuThichNguon ? t.ghiCong : "";
  const file = await xuatPhimBanDo(
    {
      W,
      H,
      FPS: 30,
      DUR: dai,
      ve: (c2d, giay) => {
        const tl = Math.min(1, giay / Math.max(0.5, dai));
        if (bmp) {
          veKenBurns(c2d, bmp, W, H, tl, so);
          veGhiCong(c2d, W, H, ghiCong);
        } else {
          // không có hình: nền tối, chỉ tên chương nếu có (lời đã có ở phụ đề, không viết lặp)
          veTamChu(c2d, W, H, canh.chuong ? mau.ten : "", canh.chuong ?? "", mau.mauChinh, tl);
        }
      },
    },
    `canh-${String(so + 1).padStart(2, "0")}.mp4`,
    undefined,
    signal,
  );
  return { file, dai, tuLieu: t };
}

/** Tấm chữ dài `dai` giây (tên phim ở đầu, tên kênh ở cuối). */
export async function dungTamChu(ten: string, dongNho: string, dongLon: string, W: number, H: number, dai: number, mau: string, signal?: AbortSignal): Promise<File> {
  return xuatPhimBanDo({ W, H, FPS: 30, DUR: dai, ve: (c2d, giay) => veTamChu(c2d, W, H, dongNho, dongLon, mau, giay / dai) }, ten, undefined, signal);
}
