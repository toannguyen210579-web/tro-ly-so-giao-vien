// Giọng đọc chạy ngay trên máy người dùng (bản máy tính NTS Dựng Phim, bản công cộng, 21/12/2026).
// Lần đầu: tải Python dựng sẵn (python-build-standalone, giấy phép PSF/MIT), cài gói tối thiểu của VieNeu
// (vieneu --no-deps + sea-g2p, onnxruntime, numpy, soundfile, soxr, kaldi-native-fbank, tokenizers, huggingface_hub, PyYAML),
// rồi tải mô hình VieNeu v3 Turbo (Apache-2.0) vào thư mục dữ liệu của app. Tổng khoảng 800 MB, một lần.
// Sau đó đọc offline: chạy py/doc_tung_cau.py (đọc từng câu, soát nhịp, đọc lại câu hỏng, cân tiếng −16 LUFS).
// Không cần khóa, không tốn tiền, không gửi chữ của người dùng đi đâu.
// Mã riêng của Nguyen Toan Studio, ap_dung.py chép vào apps/desktop/src/main/nts-tram/.
import { app } from "electron";
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import DOC_TUNG_CAU_PY from "./py/doc_tung_cau.py";

const PHIEN_BAN_CAI = 1; // tăng khi đổi danh sách gói, app sẽ cài lại phần gói
const GOI = ["sea-g2p>=0.13.0", "onnxruntime>=1.20.0", "numpy", "soundfile", "soxr", "kaldi-native-fbank>=1.20", "tokenizers>=0.20", "huggingface_hub", "PyYAML"];
const VIENEU = "vieneu==3.9.0";

export interface TrangThaiGiongMay {
  sanSang: boolean;
  dangLam: boolean;
  buoc: string;
  phanTram: number;
  loi: string;
  thuMuc: string;
}

const tt: TrangThaiGiongMay = { sanSang: false, dangLam: false, buoc: "", phanTram: 0, loi: "", thuMuc: "" };
let baoDoi: () => void = () => {};

/** Thư mục chứa Python, gói, mô hình. Đặt NTS_GIONG_MAY_DIR để thử ngoài Electron. */
export function thuMucGiongMay(): string {
  return process.env.NTS_GIONG_MAY_DIR || path.join(app.getPath("userData"), "giong-may");
}

const laWin = process.platform === "win32";
const pythonExe = () => path.join(thuMucGiongMay(), "python", laWin ? "python.exe" : "bin/python3");
const tepSanSang = () => path.join(thuMucGiongMay(), "san-sang.json");

function datTrangThai(m: Partial<TrangThaiGiongMay>): void {
  Object.assign(tt, m);
  baoDoi();
}

export function trangThaiGiongMay(): TrangThaiGiongMay {
  if (!tt.dangLam) {
    try {
      const j = JSON.parse(fs.readFileSync(tepSanSang(), "utf8")) as { phienBan?: number };
      tt.sanSang = j.phienBan === PHIEN_BAN_CAI && fs.existsSync(pythonExe());
    } catch {
      tt.sanSang = false;
    }
  }
  tt.thuMuc = thuMucGiongMay();
  return { ...tt };
}

export function khiGiongMayDoi(fn: () => void): void {
  baoDoi = fn;
}

// ---------- tải Python dựng sẵn ----------
function tenNenTang(): string {
  const may = process.arch === "arm64" ? "aarch64" : "x86_64";
  if (laWin) return `${may}-pc-windows-msvc`;
  if (process.platform === "darwin") return `${may}-apple-darwin`;
  return `${may}-unknown-linux-gnu`;
}

/** Bản CPython dựng sẵn đã thử (python-build-standalone 20261026, CPython 3.12.16): dùng trước cho ổn định. */
const PY_GHIM = { the: "20261026", ban: "3.12.16" };

/** Tìm bản CPython 3.12 dựng sẵn cho máy này: bản ghim trước, không có thì hỏi bản mới nhất trên GitHub. */
export async function timBanPython(): Promise<{ url: string; ten: string }> {
  const ten = `cpython-${PY_GHIM.ban}+${PY_GHIM.the}-${tenNenTang()}-install_only_stripped.tar.gz`;
  const url = `https://github.com/astral-sh/python-build-standalone/releases/download/${PY_GHIM.the}/${encodeURIComponent(ten)}`;
  try {
    const h = await fetch(url, { method: "HEAD", redirect: "follow", headers: { "User-Agent": "NTS-Dung-Phim" } });
    if (h.ok) return { url, ten };
  } catch {
    /* thử cách sau */
  }
  const r = await fetch("https://api.github.com/repos/astral-sh/python-build-standalone/releases/latest", {
    headers: { Accept: "application/vnd.github+json", "User-Agent": "NTS-Dung-Phim" },
  });
  if (!r.ok) throw new Error(`Không tìm được bản Python (GitHub ${r.status})`);
  const j = (await r.json()) as { assets?: Array<{ name: string; browser_download_url: string }> };
  const nt = tenNenTang().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const mau = new RegExp(`^cpython-3\\.12\\.\\d+\\+\\d+-${nt}-install_only(_stripped)?\\.tar\\.gz$`);
  const ds = (j.assets ?? []).filter((a) => mau.test(a.name));
  const chon = ds.find((a) => a.name.includes("_stripped")) ?? ds[0];
  if (!chon) throw new Error(`Không thấy bản Python cho ${tenNenTang()}`);
  return { url: chon.browser_download_url, ten: chon.name };
}

async function taiVe(url: string, tep: string, bao: (pt: number) => void): Promise<void> {
  const r = await fetch(url, { headers: { "User-Agent": "NTS-Dung-Phim" }, redirect: "follow" });
  if (!r.ok || !r.body) throw new Error(`Tải ${url} lỗi ${r.status}`);
  const tong = Number(r.headers.get("content-length") || 0);
  let da = 0;
  const dem = new TransformStream<Uint8Array, Uint8Array>({
    transform(c, ctl) {
      da += c.byteLength;
      if (tong) bao(da / tong);
      ctl.enqueue(c);
    },
  });
  const tam = `${tep}.dang-tai`;
  await pipeline(Readable.fromWeb(r.body.pipeThrough(dem) as unknown as import("node:stream/web").ReadableStream), fs.createWriteStream(tam));
  fs.renameSync(tam, tep);
}

/** Chạy một lệnh, gom dòng ra; gọi moiDong cho mỗi dòng (để hiện tiến độ). */
function chay(lenh: string, args: string[], tc: { cwd?: string; env?: NodeJS.ProcessEnv; moiDong?: (d: string) => void; gioiHanGiay?: number } = {}): Promise<{ ma: number; ra: string }> {
  return new Promise((ok) => {
    const p = spawn(lenh, args, {
      cwd: tc.cwd,
      env: { ...process.env, PYTHONUTF8: "1", PYTHONIOENCODING: "utf-8", ...tc.env },
      windowsHide: true,
    });
    let ra = "";
    let du = "";
    const nhan = (b: Buffer) => {
      const s = b.toString("utf8");
      ra += s;
      if (ra.length > 400_000) ra = ra.slice(-200_000);
      du += s;
      const dong = du.split(/\r?\n/);
      du = dong.pop() ?? "";
      for (const d of dong) tc.moiDong?.(d);
    };
    p.stdout.on("data", nhan);
    p.stderr.on("data", nhan);
    const hen = tc.gioiHanGiay ? setTimeout(() => p.kill("SIGKILL"), tc.gioiHanGiay * 1000) : null;
    p.on("error", (e) => {
      if (hen) clearTimeout(hen);
      ok({ ma: -1, ra: ra + String(e) });
    });
    p.on("close", (ma) => {
      if (hen) clearTimeout(hen);
      if (du) tc.moiDong?.(du);
      ok({ ma: ma ?? -1, ra });
    });
  });
}

const moiTruongPy = () => ({
  HF_HOME: path.join(thuMucGiongMay(), "hf"),
  HF_HUB_DISABLE_TELEMETRY: "1",
  PIP_DISABLE_PIP_VERSION_CHECK: "1",
});

function ghiMaPy(): string {
  const tep = path.join(thuMucGiongMay(), "doc_tung_cau.py");
  fs.writeFileSync(tep, DOC_TUNG_CAU_PY, "utf8");
  return tep;
}

let dangCai: Promise<void> | null = null;

/** Cài giọng trên máy (một lần). Gọi nhiều lần thì dùng chung một lượt cài. */
export function caiGiongMay(): Promise<void> {
  if (dangCai) return dangCai;
  dangCai = (async () => {
    const goc = thuMucGiongMay();
    fs.mkdirSync(goc, { recursive: true });
    datTrangThai({ dangLam: true, loi: "", buoc: "Chuẩn bị", phanTram: 0 });
    try {
      // 1. Python
      if (!fs.existsSync(pythonExe())) {
        datTrangThai({ buoc: "Tìm bản Python", phanTram: 1 });
        const ban = await timBanPython();
        const tep = path.join(goc, ban.ten);
        if (!fs.existsSync(tep)) await taiVe(ban.url, tep, (u) => datTrangThai({ buoc: "Tải Python", phanTram: 2 + Math.round(u * 13) }));
        datTrangThai({ buoc: "Giải nén Python", phanTram: 15 });
        // Windows 10 trở lên có sẵn tar.exe (bsdtar) đọc được .tar.gz
        const g = await chay("tar", ["-xzf", tep, "-C", goc], { gioiHanGiay: 600 });
        if (g.ma !== 0 || !fs.existsSync(pythonExe())) throw new Error(`Giải nén Python lỗi: ${g.ra.slice(-300)}`);
        fs.rmSync(tep, { force: true });
      }
      // 2. Gói
      datTrangThai({ buoc: "Cài gói đọc tiếng Việt", phanTram: 18 });
      let n = 0;
      const pip = await chay(pythonExe(), ["-m", "pip", "install", "--no-warn-script-location", "--prefer-binary", ...GOI], {
        env: moiTruongPy(),
        gioiHanGiay: 1800,
        moiDong: (d) => {
          if (/^(Collecting|Downloading|Installing|Successfully)/.test(d.trim())) datTrangThai({ phanTram: Math.min(45, 18 + ++n) });
        },
      });
      if (pip.ma !== 0) throw new Error(`Cài gói lỗi: ${pip.ra.slice(-400)}`);
      const vn = await chay(pythonExe(), ["-m", "pip", "install", "--no-warn-script-location", "--no-deps", VIENEU], { env: moiTruongPy(), gioiHanGiay: 600 });
      if (vn.ma !== 0) throw new Error(`Cài VieNeu lỗi: ${vn.ra.slice(-400)}`);
      // 3. Mô hình (tải từ Hugging Face vào HF_HOME), thử đọc một câu
      datTrangThai({ buoc: "Tải mô hình giọng (khoảng 500 MB)", phanTram: 48 });
      const ma = ghiMaPy();
      const thu = path.join(goc, "thu.json");
      fs.writeFileSync(thu, JSON.stringify({ giong: "Thanh Bình", cau: [{ text: "Xin chào, giọng đọc đã sẵn sàng." }] }), "utf8");
      const w = await chay(pythonExe(), [ma, thu, path.join(goc, "thu")], {
        env: moiTruongPy(),
        gioiHanGiay: 3600,
        moiDong: (d) => {
          const m = /(\d+)%\|/.exec(d);
          if (m) datTrangThai({ phanTram: Math.min(97, 48 + Math.round(Number(m[1]) * 0.49)) });
        },
      });
      if (w.ma !== 0 || !fs.existsSync(path.join(goc, "thu.wav"))) throw new Error(`Thử đọc lỗi: ${w.ra.slice(-500)}`);
      fs.writeFileSync(tepSanSang(), JSON.stringify({ phienBan: PHIEN_BAN_CAI, luc: new Date().toISOString(), python: pythonExe() }), "utf8");
      datTrangThai({ dangLam: false, sanSang: true, buoc: "Sẵn sàng", phanTram: 100 });
    } catch (e) {
      datTrangThai({ dangLam: false, sanSang: false, loi: (e as Error).message.slice(0, 600), buoc: "Lỗi" });
      throw e;
    } finally {
      dangCai = null;
    }
  })();
  return dangCai;
}

export interface CauCanDoc {
  text: string;
  doc?: string;
  hetDoan?: boolean;
}

export interface KetQuaGiongMay {
  wav: ArrayBuffer;
  cau: Array<{ text: string; bd: number; kt: number; lanDoc: number; nghiHong: string[] }>;
  giay: number;
}

let hangDoc: Promise<unknown> = Promise.resolve();

/** Đọc cả lời phim bằng giọng trên máy. Chạy lần lượt (một lượt đọc mỗi lúc). */
export function docGiongMay(cau: CauCanDoc[], giong = "Thanh Bình"): Promise<KetQuaGiongMay> {
  const viec = hangDoc.then(async () => {
    if (!trangThaiGiongMay().sanSang) throw new Error("Giọng trên máy chưa cài.");
    const tam = fs.mkdtempSync(path.join(os.tmpdir(), "nts-giong-"));
    try {
      const vao = path.join(tam, "viec.json");
      fs.writeFileSync(vao, JSON.stringify({ giong, cau }), "utf8");
      const ma = ghiMaPy(); // luôn dùng bản mã đi kèm app
      datTrangThai({ dangLam: true, buoc: "Đang đọc", phanTram: 0, loi: "" });
      const r = await chay(pythonExe(), [ma, vao, path.join(tam, "ra")], {
        env: { ...moiTruongPy(), HF_HUB_OFFLINE: "1" },
        gioiHanGiay: 7200,
        moiDong: (d) => {
          const m = /^TIEN_DO (\d+)\/(\d+)/.exec(d.trim());
          if (m) datTrangThai({ buoc: `Đang đọc câu ${m[1]}/${m[2]}`, phanTram: Math.round((100 * Number(m[1])) / Number(m[2])) });
        },
      });
      const wavTep = path.join(tam, "ra.wav");
      if (r.ma !== 0 || !fs.existsSync(wavTep)) throw new Error(`Đọc giọng lỗi: ${r.ra.slice(-500)}`);
      const j = JSON.parse(fs.readFileSync(path.join(tam, "ra.json"), "utf8")) as {
        giay: number;
        cau: Array<{ text: string; bd: number; kt: number; lan_doc: number; nghi_hong: string[] }>;
      };
      const b = fs.readFileSync(wavTep);
      return {
        wav: b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength),
        giay: j.giay,
        cau: j.cau.map((c) => ({ text: c.text, bd: c.bd, kt: c.kt, lanDoc: c.lan_doc, nghiHong: c.nghi_hong })),
      };
    } finally {
      datTrangThai({ dangLam: false, buoc: "Sẵn sàng" });
      fs.rmSync(tam, { recursive: true, force: true });
    }
  });
  hangDoc = viec.catch(() => undefined);
  return viec;
}
