// Nhặt video của các trạm trình duyệt (Flow, Firefly, fal, Vids, Colab...): xưởng tải video về thư mục Tải về
// (hoặc thả vào canh-ai\nhan) với tên tệp có mã cảnh, app tự nhận vào kho, đo, làm tấm ghép.
import { app } from "electron";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { ganTep } from "./phieu";
import { dangKhop, dsCanh, duongDan, ghiNhatKy } from "./kho";
import type { CanhAi, TramId } from "./kieu";

const DUOI = new Set([".mp4", ".mov", ".webm", ".m4v", ".mkv"]);
/** Chỉ xét tệp mới trong 4 ngày gần nhất (Tải về có nhiều tệp cũ). */
const MOI_TRONG_MS = 4 * 24 * 3600e3;

export function thuMucTaiVe(): string[] {
  const ds = [duongDan.nhan()];
  try {
    ds.push(app.getPath("downloads"));
  } catch {
    // không có thư mục Tải về
  }
  // máy không khai thư mục Tải về riêng thì Electron trả thư mục nhà: thêm <nhà>\Downloads
  const mac = path.join(os.homedir(), "Downloads");
  if (!ds.includes(mac) && fs.existsSync(mac)) ds.push(mac);
  return ds;
}

/** Đoán trạm theo tên tệp. */
function doanTram(ten: string, c: CanhAi): TramId {
  const k = `-${dangKhop(ten)}-`;
  const co = (...tu: string[]) => tu.some((t) => k.includes(`-${t}-`) || k.includes(`-${t}`));
  if (co("flow", "veo")) return "flow";
  if (co("firefly", "adobe")) return "firefly";
  if (co("fal", "h3max", "minimax")) return "fal";
  if (co("vids")) return "vids";
  if (co("colab")) return "colab";
  if (co("zerogpu", "zg")) return "zerogpu";
  if (co("kaggle")) return "kaggle";
  return c.tram === "flow" || c.tram === "firefly" || c.tram === "fal" || c.tram === "vids" || c.tram === "colab" ? c.tram : "khac";
}

/** Cảnh có mã nằm trọn trong tên tệp (theo ranh giới chữ); nhiều cảnh khớp thì lấy mã dài nhất. */
export function timCanhTheoTen(ten: string, ds: CanhAi[]): CanhAi | undefined {
  const k = `-${dangKhop(ten.replace(/\.[^.]+$/, ""))}-`;
  let tot: CanhAi | undefined;
  for (const c of ds) {
    if (c.trangThai === "bo") continue;
    const m = dangKhop(c.id);
    if (m.length < 3) continue;
    if (k.includes(`-${m}-`) && (!tot || m.length > dangKhop(tot.id).length)) tot = c;
  }
  return tot;
}

const kichCoTruoc = new Map<string, number>();

/** Một lượt quét: tệp đã đứng yên (cỡ không đổi giữa hai lượt) mới nhận. Trả số tệp đã nhận. */
export async function quetTaiVe(): Promise<number> {
  const ds = dsCanh();
  if (!ds.length) return 0;
  let dem = 0;
  for (const thu of thuMucTaiVe()) {
    let ten: string[] = [];
    try {
      ten = fs.readdirSync(thu);
    } catch {
      continue;
    }
    for (const f of ten) {
      if (!DUOI.has(path.extname(f).toLowerCase())) continue;
      const tep = path.join(thu, f);
      let st: fs.Stats;
      try {
        st = fs.statSync(tep);
      } catch {
        continue;
      }
      if (!st.isFile() || st.size < 10_000 || Date.now() - st.mtimeMs > MOI_TRONG_MS) continue;
      const c = timCanhTheoTen(f, ds);
      if (!c) continue;
      // đã nhận tệp này rồi (cùng tên gốc, cùng cỡ) thì thôi
      if (c.ketQua.some((k) => k.nguon === f)) continue;
      const truoc = kichCoTruoc.get(tep);
      kichCoTruoc.set(tep, st.size);
      if (truoc !== st.size || Date.now() - st.mtimeMs < 3000) continue;
      try {
        await ganTep(c.id, tep, doanTram(f, c));
        kichCoTruoc.delete(tep);
        dem++;
      } catch (e) {
        ghiNhatKy(`[${c.id}] không nhận được ${f}: ${(e as Error).message}`);
      }
    }
  }
  return dem;
}
