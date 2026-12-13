// TỰ CẬP NHẬT của NTS Dựng Phim (0.10.4, 13/12/2026). Mã riêng Nguyen Toan Studio, không thuộc OpenReel.
//
// Anh dặn 13/12 22h43: "tự làm, tôi không bấm mà cũng không ở máy bàn để bấm. Làm nút tự động hoàn toàn đi".
// Trước đây mỗi bản mới phải có người (hoặc Claude điều khiển máy, cần anh cho phép) bấm đúp tệp cài trên máy bàn.
// Nay app tự hỏi nhánh dung-phim-ban-windows của kho mã (công khai) 30 phút một lần: có bản mới hơn thì tự tải các phần,
// kiểm mã băm SHA-256, rồi chờ lúc rảnh (không có phim trong hàng dựng, không có cảnh AI đang làm, máy không ai đụng
// 10 phút) thì tự chạy tệp cài im lặng và tự mở lại app.
//   - Thả tệp "cai-ngay.txt" vào D:\VIET NAM TIEU DIEM\APP NTS DUNG PHIM\ → không chờ máy rảnh (vẫn chờ hết phim đang xuất).
//   - Thả tệp "khong-tu-cap-nhat.txt" vào đó → tắt tự cập nhật.
//   - Nhật ký: ...\APP NTS DUNG PHIM\cap-nhat.txt (máy không có ổ D thì trong thư mục dữ liệu của app).
import { app, net, powerMonitor } from "electron";
import { spawn } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const NGUON = "https://raw.githubusercontent.com/toannguyen210579-web/tro-ly-so-giao-vien/dung-phim-ban-windows/";
const GOC_XUONG = "D:\\VIET NAM TIEU DIEM\\APP NTS DUNG PHIM";
const NHIP_HOI = 30 * 60 * 1000;
const NHIP_CHO_RANH = 2 * 60 * 1000;
const RANH_GIAY = 10 * 60;

interface BanMoi {
  phienBan: string;
  tep: string;
  sha256: string;
  phan: string[];
}

let hen: NodeJS.Timeout | null = null;
let dangLam = false;
let banDaTai: { phienBan: string; tep: string } | null = null;

function thuMucGoc(): string {
  return process.platform === "win32" && fs.existsSync(GOC_XUONG) ? GOC_XUONG : app.getPath("userData");
}

function gio(): string {
  return new Date().toLocaleString("vi-VN", { hour12: false });
}

function ghi(dong: string): void {
  console.log(`[nts-cap-nhat] ${dong}`);
  try {
    const f = path.join(thuMucGoc(), "cap-nhat.txt");
    // giữ tệp nhỏ: quá 200 KB thì bỏ nửa đầu
    try {
      const st = fs.statSync(f);
      if (st.size > 200_000) fs.writeFileSync(f, fs.readFileSync(f, "utf8").slice(-100_000), "utf8");
    } catch {
      // chưa có tệp
    }
    fs.appendFileSync(f, `${gio()}  ${dong}\n`, "utf8");
  } catch {
    // không ghi được nhật ký thì thôi
  }
}

/** So phiên bản dạng a.b.c: >0 khi a mới hơn b. */
export function soPhienBan(a: string, b: string): number {
  const x = a.split(/[.-]/).map((n) => parseInt(n, 10) || 0);
  const y = b.split(/[.-]/).map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    const d = (x[i] ?? 0) - (y[i] ?? 0);
    if (d) return d;
  }
  return 0;
}

async function layJson(url: string): Promise<unknown> {
  const r = await net.fetch(`${url}?t=${Date.now()}`, { cache: "no-store" } as RequestInit);
  if (!r.ok) throw new Error(`HTTP ${r.status} ${url}`);
  return r.json();
}

async function taiVe(url: string, tep: string): Promise<void> {
  const r = await net.fetch(url, { cache: "no-store" } as RequestInit);
  if (!r.ok) throw new Error(`HTTP ${r.status} khi tải ${path.basename(tep)}`);
  const b = Buffer.from(await r.arrayBuffer());
  fs.writeFileSync(tep, b);
}

function bamTep(tep: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const h = crypto.createHash("sha256");
    fs.createReadStream(tep).on("data", (d) => h.update(d)).on("error", reject).on("end", () => resolve(h.digest("hex")));
  });
}

/** Có việc đang chạy thì chưa cài: phim trong hàng dựng, xuất nhanh dở, cảnh AI đang làm. */
function dangBan(): string | null {
  const hang = path.join(GOC_XUONG, "hang-dung");
  try {
    for (const f of fs.readdirSync(hang)) {
      if (/\.(oreel|openreel|mp4|mov|mkv|webm|m4a|wav|mp3)$/i.test(f) && !f.startsWith(".")) return `hàng dựng còn ${f}`;
    }
    const xong = path.join(hang, "xong");
    if (fs.existsSync(xong)) {
      for (const f of fs.readdirSync(xong)) if (f.startsWith(".nts-tam-")) return "đang xuất nhanh";
    }
  } catch {
    // không có hàng dựng
  }
  const canh = path.join(GOC_XUONG, "canh-ai", "canh");
  try {
    const now = Date.now();
    for (const f of fs.readdirSync(canh)) {
      if (!f.endsWith(".json")) continue;
      const p = path.join(canh, f);
      const st = fs.statSync(p);
      if (now - st.mtimeMs > 3 * 3600_000) continue; // trạng thái "đang" quá 3 giờ coi là kẹt, không chờ
      const j = JSON.parse(fs.readFileSync(p, "utf8").replace(/^\uFEFF/, "")) as { trangThai?: string };
      if (j.trangThai === "dang") return `cảnh AI ${f.replace(/\.json$/, "")} đang làm`;
    }
  } catch {
    // không có kho cảnh
  }
  return null;
}

async function kiemVaTai(): Promise<void> {
  const ban = (await layJson(`${NGUON}phien-ban.json`)) as Partial<BanMoi>;
  if (!ban || typeof ban.phienBan !== "string" || typeof ban.tep !== "string" || typeof ban.sha256 !== "string" || !Array.isArray(ban.phan)) {
    throw new Error("tệp phien-ban.json lạ");
  }
  const hienTai = app.getVersion();
  if (soPhienBan(ban.phienBan, hienTai) <= 0) return;
  if (banDaTai?.phienBan === ban.phienBan && fs.existsSync(banDaTai.tep)) return;
  if (!/^[\w.-]+\.exe$/i.test(ban.tep) || ban.phan.some((p) => typeof p !== "string" || !/^[\w.-]+$/.test(p))) throw new Error("tên tệp cài lạ");
  const thu = path.join(app.getPath("userData"), "nts-cap-nhat", ban.phienBan);
  fs.mkdirSync(thu, { recursive: true });
  const tepCai = path.join(thu, ban.tep);
  if (!(fs.existsSync(tepCai) && (await bamTep(tepCai)) === ban.sha256.toLowerCase())) {
    ghi(`có bản ${ban.phienBan} (đang dùng ${hienTai}), tải ${ban.phan.length} phần`);
    const tam = `${tepCai}.dang-tai`;
    fs.rmSync(tam, { force: true });
    for (const p of ban.phan) {
      const tepPhan = path.join(thu, p);
      await taiVe(`${NGUON}${encodeURIComponent(p)}`, tepPhan);
      fs.appendFileSync(tam, fs.readFileSync(tepPhan));
      fs.rmSync(tepPhan, { force: true });
    }
    const bam = await bamTep(tam);
    if (bam !== ban.sha256.toLowerCase()) {
      fs.rmSync(tam, { force: true });
      throw new Error(`mã băm bản ${ban.phienBan} không khớp (${bam.slice(0, 12)}…), bỏ`);
    }
    fs.renameSync(tam, tepCai);
    ghi(`đã tải và kiểm mã băm bản ${ban.phienBan}`);
  }
  // dọn bản cũ đã tải
  for (const d of fs.readdirSync(path.dirname(thu))) {
    if (d !== ban.phienBan) fs.rmSync(path.join(path.dirname(thu), d), { recursive: true, force: true });
  }
  banDaTai = { phienBan: ban.phienBan, tep: tepCai };
}

function thuCai(): boolean {
  if (!banDaTai || !fs.existsSync(banDaTai.tep)) return false;
  const goc = thuMucGoc();
  const coLenh = fs.existsSync(path.join(goc, "cai-ngay.txt"));
  const ban = dangBan();
  if (ban) {
    ghi(`chờ cài ${banDaTai.phienBan}: ${ban}`);
    return false;
  }
  if (!coLenh) {
    const ranh = powerMonitor.getSystemIdleTime();
    if (ranh < RANH_GIAY) return false; // có người đang dùng máy: chờ
  }
  try {
    fs.rmSync(path.join(goc, "cai-ngay.txt"), { force: true });
  } catch {
    // bỏ qua
  }
  ghi(`cài bản ${banDaTai.phienBan}${coLenh ? " (có cai-ngay.txt)" : " (máy rảnh)"}; app tự đóng rồi mở lại`);
  // Chờ app thoát hẳn rồi mới chạy tệp cài im lặng (/S), --force-run để mở lại app sau khi cài.
  // App không thoát kịp (hộp hỏi lưu dự án...) thì taskkill; dự án đã có bản tự lưu, mở lại app sẽ hỏi khôi phục.
  const lenh = `ping -n 8 127.0.0.1 >nul & taskkill /IM nts-dung-phim.exe /F >nul 2>&1 & ping -n 3 127.0.0.1 >nul & "${banDaTai.tep}" /S --force-run`;
  const p = spawn("cmd.exe", ["/d", "/s", "/c", `"${lenh}"`], { detached: true, stdio: "ignore", windowsHide: true, windowsVerbatimArguments: true });
  p.unref();
  setTimeout(() => app.quit(), 1500);
  return true;
}

async function vong(): Promise<void> {
  if (dangLam) return;
  dangLam = true;
  try {
    if (fs.existsSync(path.join(thuMucGoc(), "khong-tu-cap-nhat.txt"))) return;
    try {
      await kiemVaTai();
    } catch (e) {
      ghi(`lỗi khi hỏi hoặc tải bản mới: ${e instanceof Error ? e.message : String(e)}`);
    }
    if (thuCai()) return;
  } finally {
    dangLam = false;
  }
  if (hen) clearTimeout(hen);
  hen = setTimeout(() => void vong(), banDaTai ? NHIP_CHO_RANH : NHIP_HOI);
}

export function batDauTuCapNhat(): void {
  if (!app.isPackaged || process.platform !== "win32" || process.env.NTS_KHONG_CAP_NHAT === "1") return;
  ghi(`app ${app.getVersion()} mở, bật tự cập nhật`);
  hen = setTimeout(() => void vong(), 90 * 1000);
}

export function dungTuCapNhat(): void {
  if (hen) clearTimeout(hen);
  hen = null;
}
