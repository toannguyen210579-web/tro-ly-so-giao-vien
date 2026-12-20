// Việc bản đồ động trong app (20/12/2026): xưởng thả {"loai": "ban-do", "kich_ban": {...}} (hoặc "tep": tệp kịch bản trên
// máy bàn, hoặc "mau": "bach-dang" / mã kịch bản có sẵn) vào thư mục viec\. Phần lõi mở một cửa sổ ẩn của chính app ở
// #/nts-ban-do (nts/may-ve-ban-do.ts), trang đó vẽ bằng bộ vẽ của thẻ Bản đồ, mã hóa MP4 1920x1080 30 hình/giây rồi trả
// tệp về đây; app ghi ra "ra" (hoặc viec\xong\<tên>\<tên>.mp4) kèm tấm ghép 4 khung để soát.
// Mã riêng của Nguyen Toan Studio.
import { BrowserWindow, ipcMain } from "electron";
import fs from "node:fs";
import path from "node:path";
import { APP_INDEX } from "../protocol";
import { doVideo, tamGhep } from "./ffmpeg";
import { ghiNhatKy } from "./kho";
import { thuMucViec } from "./tram-claude";

interface ViecVe {
  kichBan?: unknown;
  mau?: string;
  chu?: unknown;
}
interface Dang {
  viec: ViecVe;
  xong: (b: Buffer) => void;
  hong: (e: Error) => void;
  tienDo?: (k: number, n: number) => void;
}

const dangVe = new Map<number, Dang>();
let daDangKy = false;

function veBuffer(x: unknown): Buffer {
  if (Buffer.isBuffer(x)) return x;
  if (x instanceof ArrayBuffer) return Buffer.from(new Uint8Array(x));
  if (ArrayBuffer.isView(x)) return Buffer.from(x.buffer, x.byteOffset, x.byteLength);
  throw new Error("trang vẽ bản đồ trả dữ liệu lạ");
}

function dangKy(): void {
  if (daDangKy) return;
  daDangKy = true;
  ipcMain.handle("nts-ban-do:lay", (e) => dangVe.get(e.sender.id)?.viec ?? null);
  ipcMain.on("nts-ban-do:tien-do", (e, k: unknown, n: unknown) => dangVe.get(e.sender.id)?.tienDo?.(Number(k), Number(n)));
  ipcMain.handle("nts-ban-do:xong", (e, du: unknown) => {
    const d = dangVe.get(e.sender.id);
    if (!d) return;
    try {
      d.xong(veBuffer(du));
    } catch (er) {
      d.hong(er as Error);
    }
  });
  ipcMain.handle("nts-ban-do:loi", (e, chu: unknown) => dangVe.get(e.sender.id)?.hong(new Error(String(chu))));
}

/** Vẽ một đoạn bản đồ trong cửa sổ ẩn, trả tệp MP4. */
export function veBanDo(viec: ViecVe, tienDo?: (k: number, n: number) => void, gioiHanPhut = 30): Promise<Buffer> {
  dangKy();
  return new Promise((ok, hong) => {
    const win = new BrowserWindow({
      show: false,
      width: 640,
      height: 360,
      title: "NTS vẽ bản đồ",
      webPreferences: {
        preload: path.join(__dirname, "../preload/index.js"),
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        webSecurity: true,
        spellcheck: false,
        backgroundThrottling: false,
      },
    });
    const id = win.webContents.id;
    let xongRoi = false;
    const ket = (loi?: Error, b?: Buffer) => {
      if (xongRoi) return;
      xongRoi = true;
      clearTimeout(hen);
      dangVe.delete(id);
      if (!win.isDestroyed()) win.destroy();
      if (loi || !b) hong(loi ?? new Error("không có dữ liệu"));
      else ok(b);
    };
    const hen = setTimeout(() => ket(new Error(`vẽ bản đồ quá ${gioiHanPhut} phút`)), gioiHanPhut * 60e3);
    dangVe.set(id, { viec, xong: (b) => ket(undefined, b), hong: (e) => ket(e), tienDo });
    win.webContents.on("render-process-gone", (_e, d) => ket(new Error(`cửa sổ vẽ bản đồ dừng: ${d.reason}`)));
    win.webContents.on("did-fail-load", (_e, ma, mo) => ket(new Error(`không mở được trang vẽ bản đồ: ${ma} ${mo}`)));
    void win.loadURL(`${APP_INDEX}#/nts-ban-do`);
  });
}

/** Việc "ban-do" trong thư mục viec\. */
export async function viecBanDo(ten: string, v: Record<string, unknown>): Promise<Record<string, unknown>> {
  let kichBan: unknown = v.kich_ban;
  if (!kichBan && typeof v.tep === "string") kichBan = JSON.parse(fs.readFileSync(v.tep, "utf8").replace(/^\uFEFF/, ""));
  const mau = typeof v.mau === "string" ? v.mau : undefined;
  if (!kichBan && !mau) throw new Error("việc ban-do cần kich_ban (kịch bản JSON), tep (đường dẫn tệp kịch bản trên máy bàn) hoặc mau (bach-dang, inca-hanh-quan, cajamarca-phuc-kich)");
  const ra = typeof v.ra === "string" && v.ra ? v.ra : path.join(thuMucViec(), "xong", ten, `${ten}.mp4`);
  if (!/\.mp4$/i.test(ra)) throw new Error("\"ra\" phải là đường dẫn tệp .mp4");
  fs.mkdirSync(path.dirname(ra), { recursive: true });
  const batDau = Date.now();
  let baoLuc = 0;
  const du = await veBanDo({ kichBan, mau, chu: v.chu }, (k, n) => {
    if (Date.now() - baoLuc > 60e3) {
      baoLuc = Date.now();
      ghiNhatKy(`Bản đồ ${ten}: ${k}/${n} khung`);
    }
  });
  const tam = `${ra}.tam`;
  fs.writeFileSync(tam, du);
  fs.renameSync(tam, ra);
  const so = await doVideo(ra);
  const ghep = await tamGhep(ra, so.giay, ra.replace(/\.mp4$/i, "-ghep.jpg"));
  return { ra, giay: Math.round(so.giay * 100) / 100, rong: so.rong, cao: so.cao, byte: so.byte, tam_ghep: ghep ?? null, giay_lam: Math.round((Date.now() - batDau) / 1000) };
}
