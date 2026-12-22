// Trạm cảnh AI của NTS Dựng Phim (phần máy tính, Electron): nối IPC cho thẻ "Trạm AI" và bật bộ điều phối.
// Mã riêng của Nguyen Toan Studio, ap_dung.py chép vào apps/desktop/src/main/nts-tram/.
import { BrowserWindow, dialog, ipcMain, shell } from "electron";
import fs from "node:fs";
import path from "node:path";
import { anhChup, batDau, caiDat, claude, dung, kaggle, luuCaiDat, modal, motLuot, themTuGiaoDien, zerogpu } from "./dieu-phoi";
import { thuMucViec } from "./tram-claude";
import { duongDan, ghiNhatKy, khiKhoDoi, khoGoc, tenAnToan } from "./kho";
import { BAN_THU } from "./ban-thu";
import { MOI_TRAM, type TramId } from "./kieu";
import { caiGiongMay, docGiongMay, khiGiongMayDoi, trangThaiGiongMay, type CauCanDoc } from "./giong-may";

let henBao: NodeJS.Timeout | null = null;
function baoGiaoDien(): void {
  if (henBao) return;
  henBao = setTimeout(() => {
    henBao = null;
    for (const w of BrowserWindow.getAllWindows()) {
      if (!w.isDestroyed()) w.webContents.send("nts-tram:doi");
    }
  }, 400);
}

const laTram = (x: unknown): x is TramId => typeof x === "string" && (MOI_TRAM as readonly string[]).includes(x);

function trongKho(tep: string): boolean {
  const g = path.resolve(khoGoc()).toLowerCase();
  const t = path.resolve(tep).toLowerCase();
  return t === g || t.startsWith(g + path.sep.toLowerCase()) || t.startsWith(g + "/");
}

function ghiLenh(lenh: Record<string, unknown>): void {
  const tep = path.join(duongDan.phieu(), `giao-dien-lenh-${Date.now()}.json`);
  fs.writeFileSync(tep, JSON.stringify({ lenh: [lenh] }), "utf8");
  const t = new Date(Date.now() - 5000);
  fs.utimesSync(tep, t, t);
}

export function batDauTramAi(): void {
  try {
    khoGoc();
  } catch (e) {
    console.error("[nts-tram] không tạo được kho:", e);
    return;
  }
  khiKhoDoi(baoGiaoDien);
  khiGiongMayDoi(baoGiaoDien);

  // Giọng đọc trên máy (bản công cộng): cài một lần, đọc offline bằng VieNeu, không cần khóa
  ipcMain.handle("nts-tram:giong-may-trang-thai", () => trangThaiGiongMay());
  ipcMain.handle("nts-tram:giong-may-cai", async () => {
    caiGiongMay().catch(() => undefined); // chạy nền; giao diện xem tiến độ qua trạng thái
    return trangThaiGiongMay();
  });
  ipcMain.handle("nts-tram:giong-may-doc", async (_e, a: { cau?: unknown; giong?: unknown }) => {
    const cau = (Array.isArray(a?.cau) ? a.cau : [])
      .filter((c): c is CauCanDoc => !!c && typeof (c as CauCanDoc).text === "string" && !!(c as CauCanDoc).text.trim())
      .slice(0, 2000)
      .map((c) => ({ text: c.text.slice(0, 1000), doc: typeof c.doc === "string" ? c.doc.slice(0, 1500) : undefined, hetDoan: !!c.hetDoan }));
    if (!cau.length) throw new Error("Chưa có lời đọc.");
    const giong = typeof a?.giong === "string" && /^[\p{L} ]{2,30}$/u.test(a.giong) ? a.giong : "Thiện Minh";
    return docGiongMay(cau, giong);
  });

  ipcMain.handle("nts-tram:anh-chup", () => anhChup());
  // Trợ lý Claude: người dùng dán khóa Claude API (tổ chức Console đã nối với gói Max) ngay trong app
  ipcMain.handle("nts-tram:claude-khoa", async (_e, a: { khoa?: unknown }) => {
    const kq = await claude.luuKhoa(String(a?.khoa ?? ""));
    baoGiaoDien();
    return kq;
  });
  ipcMain.handle("nts-tram:claude-ngat", async () => {
    await claude.ngat();
    baoGiaoDien();
    return {};
  });
  ipcMain.handle("nts-tram:claude-tu-soat", (_e, a: { bat?: unknown }) => {
    luuCaiDat({ ...caiDat(), claudeTuSoat: !!a?.bat });
    baoGiaoDien();
    return {};
  });
  ipcMain.handle("nts-tram:mo-viec", () => shell.openPath(thuMucViec()));
  ipcMain.handle("nts-tram:chay-ngay", async () => {
    await motLuot();
    return anhChup();
  });
  ipcMain.handle("nts-tram:noi", async (_e, a: { tram?: unknown }) => {
    if (a?.tram === "modal") return { url: await modal.batDauNoi(baoGiaoDien) };
    if (a?.tram === "kaggle") return { url: await kaggle.batDauNoi(baoGiaoDien) };
    if (a?.tram === "zerogpu") {
      await zerogpu.batDauNoi(baoGiaoDien);
      return {};
    }
    throw new Error("Trạm này không cần nối");
  });
  ipcMain.handle("nts-tram:ngat", async (_e, a: { tram?: unknown }) => {
    if (a?.tram === "modal") await modal.ngat();
    else if (a?.tram === "kaggle") await kaggle.ngat();
    else if (a?.tram === "zerogpu") await zerogpu.ngat();
    ghiNhatKy(`ngắt trạm ${String(a?.tram)}`);
    baoGiaoDien();
  });
  ipcMain.handle("nts-tram:tam-dung", (_e, a: { tram?: unknown; dung?: unknown }) => {
    if (!laTram(a?.tram)) throw new Error("trạm lạ");
    const cd = caiDat();
    cd.tamDung = cd.tamDung.filter((t) => t !== a.tram);
    if (a.dung === true) cd.tamDung.push(a.tram);
    luuCaiDat(cd);
    baoGiaoDien();
  });
  ipcMain.handle("nts-tram:anh-song-kieu", (_e, a: { kieu?: unknown }) => {
    const cd = caiDat();
    cd.anhSong = a?.kieu === "may" ? "may" : "modal";
    luuCaiDat(cd);
    baoGiaoDien();
  });
  ipcMain.handle("nts-tram:them", async (_e, a: Record<string, unknown>) => {
    const id = tenAnToan(String(a?.id ?? ""));
    const tram = laTram(a?.tram) ? a.tram : "modal";
    const ten = themTuGiaoDien({
      id,
      phim: tenAnToan(String(a?.phim ?? "chung")),
      prompt: String(a?.prompt ?? ""),
      anh: typeof a?.anh === "string" && a.anh ? a.anh : undefined,
      giay: typeof a?.giay === "number" ? a.giay : undefined,
      tram,
      duPhong: Array.isArray(a?.duPhong) ? (a.duPhong as unknown[]).filter(laTram) : undefined,
      moTa: typeof a?.moTa === "string" ? a.moTa : undefined,
    });
    await motLuot();
    return ten;
  });
  ipcMain.handle("nts-tram:lenh", async (_e, a: Record<string, unknown>) => {
    const lam = String(a?.lam ?? "");
    if (!["lam-lai", "bo", "chon", "gan"].includes(lam)) throw new Error("lệnh lạ");
    ghiLenh({ ...a, lam });
    await motLuot();
  });
  ipcMain.handle("nts-tram:doc-tep", (_e, a: { tep?: unknown }) => {
    const tep = String(a?.tep ?? "");
    if (!tep || !trongKho(tep)) throw new Error("chỉ đọc được tệp trong kho cảnh");
    const b = fs.readFileSync(tep);
    return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
  });
  ipcMain.handle("nts-tram:chon-tep", async (e, a: { loai?: unknown }) => {
    const w = BrowserWindow.fromWebContents(e.sender) ?? undefined;
    const anh = a?.loai !== "video";
    const tuyChon: Electron.OpenDialogOptions = {
      title: anh ? "Chọn ảnh khung đầu đã soát" : "Chọn video của cảnh",
      properties: ["openFile"],
      filters: anh ? [{ name: "Ảnh", extensions: ["jpg", "jpeg", "png", "webp"] }] : [{ name: "Video", extensions: ["mp4", "mov", "webm", "m4v"] }],
    };
    const kq = await (w ? dialog.showOpenDialog(w, tuyChon) : dialog.showOpenDialog(tuyChon));
    return kq.canceled ? "" : kq.filePaths[0] ?? "";
  });
  ipcMain.handle("nts-tram:mo-kho", () => shell.openPath(khoGoc()));
  ipcMain.handle("nts-tram:mo-link", (_e, a: { url?: unknown }) => {
    const u = String(a?.url ?? "");
    if (!/^https:\/\/(modal\.com|www\.kaggle\.com|huggingface\.co)\//.test(u)) throw new Error("đường dẫn lạ");
    return shell.openExternal(u);
  });

  if (!BAN_THU) batDau(); // bản thử không nhận việc của xưởng
}

export function dungTramAi(): void {
  dung();
}
