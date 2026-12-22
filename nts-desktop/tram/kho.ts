// Kho cảnh AI trên đĩa: mỗi cảnh một tệp JSON, video theo phim, nhật ký. Xưởng phim (Claude) đọc được kho này
// qua cầu nối máy bàn; app là bên duy nhất ghi các tệp trong canh\ và video\.
import { app } from "electron";
import fs from "node:fs";
import path from "node:path";
import { BAN_THU } from "./ban-thu";
import type { CanhAi, KetQua, TramId } from "./kieu";

const GOC_XUONG = "D:\\VIET NAM TIEU DIEM\\APP NTS DUNG PHIM";

let goc = "";

/** Thư mục gốc của kho: ổ D của xưởng nếu có, không thì trong thư mục dữ liệu của app. */
export function khoGoc(): string {
  if (goc) return goc;
  const tuDat = process.env.NTS_KHO_CANH;
  if (tuDat) goc = tuDat;
  else if (BAN_THU) goc = path.join(app.getPath("userData"), "canh-ai");
  else if (process.platform === "win32" && fs.existsSync(GOC_XUONG)) goc = path.join(GOC_XUONG, "canh-ai");
  else goc = path.join(app.getPath("userData"), "canh-ai");
  for (const d of ["phieu", "phieu/da-nhan", "phieu/loi", "canh", "video", "anh", "tam", "nhan"]) {
    fs.mkdirSync(path.join(goc, d), { recursive: true });
  }
  return goc;
}

export const duongDan = {
  phieu: () => path.join(khoGoc(), "phieu"),
  canh: (id: string) => path.join(khoGoc(), "canh", `${id}.json`),
  video: (phim: string) => path.join(khoGoc(), "video", tenAnToan(phim || "chung")),
  anh: () => path.join(khoGoc(), "anh"),
  tam: () => path.join(khoGoc(), "tam"),
  /** Thả video vào đây (tên có mã cảnh) thì app nhận như tệp tải về. */
  nhan: () => path.join(khoGoc(), "nhan"),
  tram: () => path.join(khoGoc(), "tram.json"),
  nhatKy: () => path.join(khoGoc(), "nhat-ky.txt"),
  /** Đường dẫn cần bấm để nối trạm, để xưởng đọc được mà mở trên Chrome. */
  ketNoi: () => path.join(khoGoc(), "can-bam-de-noi.txt"),
};

/** Tên tệp, mã cảnh: chỉ chữ không dấu, số, - _ . */
export function tenAnToan(s: string): string {
  return boDau(String(s)).replace(/[^A-Za-z0-9._-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 80) || "x";
}

export function boDau(s: string): string {
  return s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d").replace(/Đ/g, "D");
}

/** Dạng so khớp: thường, không dấu, mọi ký tự khác chữ số thành "-". */
export function dangKhop(s: string): string {
  return boDau(s).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
}

export function bayGio(): string {
  return new Date().toISOString();
}

/** Giờ Việt Nam dễ đọc cho nhật ký. */
export function gioVN(d = new Date()): string {
  const t = new Date(d.getTime() + 7 * 3600e3).toISOString();
  return `${t.slice(8, 10)}/${t.slice(5, 7)} ${t.slice(11, 19)}`;
}

export function ghiNhatKy(dong: string): void {
  try {
    fs.appendFileSync(duongDan.nhatKy(), `${gioVN()} ${dong}\n`, "utf8");
  } catch {
    // ổ đầy hay bị khóa: bỏ qua, không làm hỏng việc chính
  }
}

export function ghiJson(tep: string, du: unknown): void {
  fs.mkdirSync(path.dirname(tep), { recursive: true });
  const tam = `${tep}.${process.pid}.tam`;
  fs.writeFileSync(tam, JSON.stringify(du, null, 1), "utf8");
  fs.renameSync(tam, tep);
}

export function docJson<T>(tep: string): T | null {
  try {
    return JSON.parse(fs.readFileSync(tep, "utf8").replace(/^\uFEFF/, "")) as T;
  } catch {
    return null;
  }
}

// ---- Cảnh ----
const boNho = new Map<string, CanhAi>();
let daNap = false;

export function napCanh(): void {
  if (daNap) return;
  daNap = true;
  const d = path.join(khoGoc(), "canh");
  for (const f of fs.readdirSync(d)) {
    if (!f.endsWith(".json")) continue;
    const c = docJson<CanhAi>(path.join(d, f));
    if (c && c.id) {
      // app tắt giữa lúc chạy: việc đang dở coi như chưa chạy
      if (c.trangThai === "dang") c.trangThai = "cho";
      c.ketQua ??= [];
      c.nhatKy ??= [];
      c.duPhong ??= [];
      boNho.set(c.id, c);
    }
  }
}

export function dsCanh(): CanhAi[] {
  napCanh();
  return [...boNho.values()].sort((a, b) => (a.phim === b.phim ? a.id.localeCompare(b.id) : a.phim.localeCompare(b.phim)));
}

export function layCanh(id: string): CanhAi | undefined {
  napCanh();
  return boNho.get(id);
}

let khiDoi: (() => void) | null = null;
export function khiKhoDoi(fn: () => void): void {
  khiDoi = fn;
}
export function baoDoi(): void {
  khiDoi?.();
}

export function luuCanh(c: CanhAi, viec?: string): void {
  napCanh();
  c.capNhat = bayGio();
  if (viec) {
    c.nhatKy.push(`${gioVN()} ${viec}`);
    if (c.nhatKy.length > 40) c.nhatKy.splice(0, c.nhatKy.length - 40);
    ghiNhatKy(`[${c.id}] ${viec}`);
  }
  boNho.set(c.id, c);
  ghiJson(duongDan.canh(c.id), c);
  baoDoi();
}

/** Chuyển cảnh sang trạm dự phòng kế tiếp; hết dự phòng thì báo hỏng. */
export function chuyenDuPhong(c: CanhAi, lyDo: string): void {
  const ke = c.duPhong.shift();
  if (ke) {
    const cu = c.tram;
    c.tram = ke;
    c.trangThai = laTramTaiVe(ke) ? "cho-tai" : "cho";
    c.loi = lyDo;
    luuCanh(c, `${cu} không làm được (${lyDo}); chuyển sang ${ke}`);
  } else {
    c.trangThai = "loi";
    c.loi = lyDo;
    luuCanh(c, `hỏng: ${lyDo}`);
  }
}

export function laTramTaiVe(t: TramId): boolean {
  return t === "flow" || t === "firefly" || t === "fal" || t === "vids" || t === "colab" || t === "khac";
}

/** Đặt tên tệp video mới trong kho cho cảnh: <id>__<trạm>[_2].mp4 */
export function tenVideoMoi(c: CanhAi, tram: TramId, duoi = ".mp4"): string {
  const thu = duongDan.video(c.phim);
  fs.mkdirSync(thu, { recursive: true });
  let n = 1;
  for (;;) {
    const ten = `${c.id}__${tram}${n > 1 ? `_${n}` : ""}${duoi}`;
    const p = path.join(thu, ten);
    if (!fs.existsSync(p)) return p;
    n++;
  }
}

/** Chuyển tệp (khác ổ thì chép rồi xóa). */
export function chuyenTep(tu: string, den: string, giuGoc = false): void {
  fs.mkdirSync(path.dirname(den), { recursive: true });
  if (!giuGoc) {
    try {
      fs.renameSync(tu, den);
      return;
    } catch {
      // khác ổ: chép
    }
  }
  fs.copyFileSync(tu, den);
  if (!giuGoc) {
    try {
      fs.unlinkSync(tu);
    } catch {
      // tệp đang mở ở nơi khác: để lại
    }
  }
}

export function themKetQua(c: CanhAi, kq: KetQua): void {
  c.ketQua.push(kq);
  c.trangThai = "xong";
  c.loi = undefined;
  luuCanh(c, `có video ${path.basename(kq.tep)} (${kq.tram}, ${kq.giay.toFixed(1)} giây, ${kq.rong}x${kq.cao})`);
}

/** Video sẽ dùng để dựng: tệp đã chọn, không thì kết quả mới nhất. */
export function videoDung(c: CanhAi): KetQua | undefined {
  if (c.chon) {
    const k = c.ketQua.find((x) => x.tep === c.chon);
    if (k) return k;
  }
  return c.ketQua[c.ketQua.length - 1];
}
