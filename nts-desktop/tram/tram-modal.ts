// Trạm Modal: app tự nối tài khoản Modal (trang Cho phép như "modal token new"), rồi tự tạo máy tạm
// (Sandbox) bằng bộ Modal cho JavaScript: máy CPU kiểm mô hình trong Volume wan22-model, máy H100 chạy Wan 2.2 A14B
// từ ảnh khung đầu, lấy video về kho. Trạm Ảnh sống cũng chạy ở đây (máy CPU, MiDaS).
// Tiền: chỉ dùng phần miễn phí 30 USD/tháng của Modal; app tự đếm và dừng ở trần đặt trong tram.json (mặc định 27 USD).
import { session, shell } from "electron";
import fs from "node:fs";
import path from "node:path";
import { getKeyStore } from "../ipc/keychain";
import { doVideo, tamGhep } from "./ffmpeg";
import { bayGio, duongDan, ghiJson, ghiNhatKy, chuyenTep, docJson, luuCanh, tenVideoMoi, themKetQua, chuyenDuPhong } from "./kho";
import { MO_HINH_TRAM, type CanhAi } from "./kieu";
import WAN_PY from "./py/wan_i2v.py";
import CHUAN_BI_PY from "./py/chuan_bi.py";
import ANH_SONG_PY from "./py/anh_song.py";
import LO_ANH_SONG_PY from "./py/lo_anh_song.py";

const KHOA_ID = "nts-modal-token-id";
const KHOA_BI_MAT = "nts-modal-token-secret";
const TEN_APP = "nts-tram-canh";
/** Giá ước (USD/giây) để tự đếm tiền: H100 + 8 nhân + 128 GB; máy CPU 8 nhân + 16 GB. */
const GIA_GPU = 0.00149;
const GIA_CPU = 0.00016;

// ---------- Ghi nhận tiền đã dùng trong tháng ----------
interface SoTien {
  thang: string;
  usd: number;
  tran: number;
}
function tepTien(): string {
  return path.join(path.dirname(duongDan.tram()), "modal-tien.json");
}
export function docTien(): SoTien {
  const thang = new Date().toISOString().slice(0, 7);
  const s = docJson<SoTien>(tepTien());
  if (!s || s.thang !== thang) return { thang, usd: 0, tran: s?.tran ?? 27 };
  return s;
}
function congTien(usd: number): void {
  const s = docTien();
  s.usd = Math.round((s.usd + usd) * 1000) / 1000;
  ghiJson(tepTien(), s);
}

// ---------- Gọi gRPC không cần mã (trang Cho phép) ----------
function vi(n: number): number[] {
  const o: number[] = [];
  let x = n >>> 0;
  while (x > 127) {
    o.push((x & 127) | 128);
    x >>>= 7;
  }
  o.push(x);
  return o;
}
function truongChu(so: number, s: string): number[] {
  const b = [...Buffer.from(s, "utf8")];
  return [...vi((so << 3) | 2), ...vi(b.length), ...b];
}
function truongThuc(so: number, f: number): number[] {
  const b = Buffer.alloc(4);
  b.writeFloatLE(f);
  return [...vi((so << 3) | 5), ...b];
}
function docTruong(buf: Buffer): Map<number, string | number | boolean> {
  const m = new Map<number, string | number | boolean>();
  let i = 0;
  const doc = (): number => {
    let r = 0;
    let s = 0;
    for (;;) {
      const b = buf[i++];
      r += (b & 127) * 2 ** s;
      if (b < 128) return r;
      s += 7;
    }
  };
  while (i < buf.length) {
    const k = doc();
    const so = Math.floor(k / 8);
    const kieu = k & 7;
    if (kieu === 0) m.set(so, doc());
    else if (kieu === 2) {
      const n = doc();
      m.set(so, buf.subarray(i, i + n).toString("utf8"));
      i += n;
    } else if (kieu === 5) i += 4;
    else if (kieu === 1) i += 8;
    else break;
  }
  return m;
}

async function datProxyGrpc(): Promise<void> {
  try {
    const p = await session.defaultSession.resolveProxy("https://api.modal.com");
    const m = /PROXY\s+([^;\s]+)/i.exec(p);
    if (m && !process.env.grpc_proxy) process.env.grpc_proxy = `http://${m[1]}`;
  } catch {
    // không đọc được cấu hình mạng: đi thẳng
  }
}

/** Kiểu máy khách gửi kèm: trước hết như bộ Modal cho JavaScript; máy chủ từ chối thì thử như lệnh modal của Python. */
let kieuKhach: [string, string] = ["8", "1.0.0"];

async function goiKhongMa(phuongThuc: string, du: number[], hanMs: number): Promise<Map<number, string | number | boolean>> {
  try {
    return await goiKhongMaMot(phuongThuc, du, hanMs);
  } catch (e) {
    const m = String((e as Error).message);
    if (kieuKhach[0] === "8" && /UNIMPLEMENTED|INVALID_ARGUMENT|FAILED_PRECONDITION|client|version/i.test(m) && !/DEADLINE/i.test(m)) {
      kieuKhach = ["1", "1.3.0"];
      ghiNhatKy(`Modal: máy chủ không nhận kiểu máy khách JS (${m.slice(0, 120)}), thử kiểu Python`);
      return goiKhongMaMot(phuongThuc, du, hanMs);
    }
    throw e;
  }
}

async function goiKhongMaMot(phuongThuc: string, du: number[], hanMs: number): Promise<Map<number, string | number | boolean>> {
  await datProxyGrpc();
  const grpc = await import("@grpc/grpc-js");
  const kh = new grpc.Client("api.modal.com:443", grpc.credentials.createSsl());
  const md = new grpc.Metadata();
  md.set("x-modal-client-type", kieuKhach[0]);
  md.set("x-modal-client-version", kieuKhach[1]);
  if (kieuKhach[0] === "8") md.set("x-modal-libmodal-version", "modal-js/0.12.0");
  try {
    return await new Promise((ok, hong) => {
      kh.makeUnaryRequest(
        `/modal.client.ModalClient/${phuongThuc}`,
        (x: Buffer) => x,
        (x: Buffer) => x,
        Buffer.from(du),
        md,
        { deadline: new Date(Date.now() + hanMs) },
        (loi: Error | null, kq?: Buffer) => (loi ? hong(loi) : ok(docTruong(kq ?? Buffer.alloc(0)))),
      );
    });
  } finally {
    kh.close();
  }
}

// ---------- Trạm ----------
export class TramModal {
  choBam: string | undefined;
  loiGanNhat: string | undefined;
  dangChay = 0;
  tenWorkspace = "";
  private daNoiNho: boolean | null = null;
  private dangNoi = false;

  async daNoi(): Promise<boolean> {
    if (this.daNoiNho !== null) return this.daNoiNho;
    try {
      this.daNoiNho = !!(await getKeyStore().get(KHOA_ID)) && !!(await getKeyStore().get(KHOA_BI_MAT));
    } catch {
      this.daNoiNho = false;
    }
    return this.daNoiNho;
  }

  /** Mở trang Cho phép của Modal (trình duyệt mặc định), chờ bấm tối đa 15 phút rồi cất mã vào kho khóa của máy. */
  async batDauNoi(baoDoi: () => void): Promise<string> {
    if (this.dangNoi && this.choBam) return this.choBam;
    this.dangNoi = true;
    try {
      const r = await goiKhongMa("TokenFlowCreate", [...truongChu(3, "nts-dung-phim")], 30_000);
      const id = String(r.get(1) ?? "");
      const url = String(r.get(2) ?? "");
      const bm = String(r.get(4) ?? "");
      if (!id || !url) throw new Error("Modal không trả trang Cho phép");
      this.choBam = url;
      fs.writeFileSync(duongDan.ketNoi(), `Modal: ${url}\n`, "utf8");
      ghiNhatKy(`Modal: chờ bấm Cho phép ở ${url}`);
      void shell.openExternal(url);
      baoDoi();
      void (async () => {
        const het = Date.now() + 15 * 60e3;
        try {
          while (Date.now() < het) {
            const w = await goiKhongMa(
              "TokenFlowWait",
              [...truongThuc(1, 40), ...truongChu(2, id), ...truongChu(3, bm)],
              55_000,
            ).catch(() => null);
            if (!w) continue;
            const tid = String(w.get(1) ?? "");
            const tsec = String(w.get(2) ?? "");
            if (tid && tsec) {
              await getKeyStore().set(KHOA_ID, tid);
              await getKeyStore().set(KHOA_BI_MAT, tsec);
              this.daNoiNho = true;
              this.tenWorkspace = String(w.get(4) ?? "");
              ghiNhatKy(`Modal: đã nối (workspace ${this.tenWorkspace})`);
              return;
            }
          }
          this.loiGanNhat = "Hết 15 phút chưa bấm Cho phép";
        } finally {
          this.choBam = undefined;
          this.dangNoi = false;
          try {
            fs.unlinkSync(duongDan.ketNoi());
          } catch {
            // không có
          }
          baoDoi();
        }
      })();
      return url;
    } catch (e) {
      this.dangNoi = false;
      this.loiGanNhat = `Không mở được trang Cho phép: ${(e as Error).message}`;
      throw e;
    }
  }

  async ngat(): Promise<void> {
    await getKeyStore().delete(KHOA_ID);
    await getKeyStore().delete(KHOA_BI_MAT);
    this.daNoiNho = false;
  }

  private async khach() {
    await datProxyGrpc();
    const { ModalClient } = await import("modal");
    const tokenId = (await getKeyStore().get(KHOA_ID)) ?? "";
    const tokenSecret = (await getKeyStore().get(KHOA_BI_MAT)) ?? "";
    if (!tokenId || !tokenSecret) throw new Error("Modal chưa nối");
    return new ModalClient({ tokenId, tokenSecret });
  }

  conTien(): boolean {
    const t = docTien();
    return t.usd < t.tran;
  }

  /** Chạy lô Wan 2.2 A14B cho các cảnh (đều có ảnh khung đầu). */
  async chayWan(ds: CanhAi[], baoDoi: () => void): Promise<void> {
    if (!ds.length) return;
    const t = docTien();
    // mỗi cảnh nhanh khoảng 4 phút, đầy đủ khoảng 20 phút, cộng 6 phút nạp mô hình
    const uocGiay = 360 + ds.reduce((s, c) => s + ((c.tuyChon?.che_do ?? "nhanh") === "nhanh" ? 240 : 1200), 0);
    const conLai = t.tran - t.usd;
    let lam = ds;
    if (uocGiay * GIA_GPU > conLai) {
      const vua = Math.max(0, Math.floor((conLai / GIA_GPU - 360) / 300));
      lam = ds.slice(0, vua);
      for (const c of ds.slice(vua)) chuyenDuPhong(c, `Modal sắp chạm trần ${t.tran} USD tháng này`);
      if (!lam.length) return;
    }
    const mc = await this.khach();
    const app = await mc.apps.fromName(TEN_APP, { createIfMissing: true });
    const vol = await mc.volumes.fromName("wan22-model", { createIfMissing: true });
    const tam = path.join(duongDan.tam(), `modal-${Date.now()}`);
    fs.mkdirSync(tam, { recursive: true });
    for (const c of lam) {
      c.trangThai = "dang";
      luuCanh(c, "Modal: chuẩn bị máy");
    }
    this.dangChay = lam.length;
    baoDoi();
    const canLora = lam.some((c) => (c.tuyChon?.che_do ?? "nhanh") === "nhanh");
    // 1. Máy CPU: kiểm mô hình trong Volume, thiếu thì tải
    const t0c = Date.now();
    const anhCpu = mc.images
      .fromRegistry("python:3.11-slim")
      .dockerfileCommands(["RUN pip install --no-cache-dir 'huggingface_hub[hf_transfer]>=0.34,<1'"]);
    const sbc = await mc.sandboxes.create(app, anhCpu, {
      cpu: 4, memoryMiB: 8192, timeoutMs: 3 * 3600e3, volumes: { "/model": vol }, env: { HF_HUB_ENABLE_HF_TRANSFER: "1" },
    });
    try {
      fs.writeFileSync(path.join(tam, "chuan_bi.py"), CHUAN_BI_PY, "utf8");
      await sbc.filesystem.copyFromLocal(path.join(tam, "chuan_bi.py"), "/tmp/chuan_bi.py");
      const p = await sbc.exec(["python", "-u", "/tmp/chuan_bi.py", ...(canLora ? ["--lora"] : [])], { stdout: "pipe", stderr: "pipe" });
      const [ra, loi] = await Promise.all([p.stdout.readText(), p.stderr.readText()]);
      const ma = await p.wait();
      ghiNhatKy(`Modal chuẩn bị: ${ra.trim().split("\n").slice(-3).join(" | ")}`);
      if (ma !== 0 || !ra.includes("CHUAN_BI_XONG")) throw new Error(`chuẩn bị mô hình lỗi: ${loi.slice(-400)}`);
    } finally {
      await sbc.terminate().catch(() => undefined);
      congTien(((Date.now() - t0c) / 1000) * GIA_CPU);
    }
    // 2. Máy GPU
    const jobs = lam.map((c) => ({
      id: c.id,
      anh: `/w/anh/${c.id}${path.extname(c.anh ?? ".jpg") || ".jpg"}`,
      prompt: c.prompt,
      neg: c.neg ?? "",
      seed: c.seed ?? 1 + (c.lanThu ?? 0) * 7,
      ...c.tuyChon,
    }));
    const nganSach = Math.min(4 * 3600, Math.max(1800, Math.floor((t.tran - docTien().usd) / GIA_GPU) - 600));
    fs.writeFileSync(path.join(tam, "jobs.json"), JSON.stringify({ ngan_sach_giay: nganSach, jobs }), "utf8");
    fs.writeFileSync(path.join(tam, "wan_i2v.py"), WAN_PY, "utf8");
    const anhGpu = mc.images
      .fromRegistry("python:3.11-slim")
      .dockerfileCommands([
        "RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg && rm -rf /var/lib/apt/lists/*",
        "RUN pip install --no-cache-dir torch==2.6.0 torchvision==0.21.0 'diffusers>=0.35.0' 'transformers>=4.49,<5' accelerate peft ftfy imageio imageio-ffmpeg sentencepiece safetensors numpy pillow",
      ]);
    const t0 = Date.now();
    const sb = await mc.sandboxes.create(app, anhGpu, {
      gpu: "H100", cpu: 8, memoryMiB: 131072, timeoutMs: (nganSach + 1800) * 1000, volumes: { "/model": vol },
    });
    const conCho = new Set(lam.map((c) => c.id));
    try {
      await (await sb.exec(["mkdir", "-p", "/w/anh", "/w/out"])).wait();
      await sb.filesystem.copyFromLocal(path.join(tam, "jobs.json"), "/w/jobs.json");
      await sb.filesystem.copyFromLocal(path.join(tam, "wan_i2v.py"), "/w/wan_i2v.py");
      for (const c of lam) await sb.filesystem.copyFromLocal(c.anh!, `/w/anh/${c.id}${path.extname(c.anh!) || ".jpg"}`);
      for (const c of lam) luuCanh(c, "Modal: máy H100 đã bật, đang nạp mô hình");
      const p = await sb.exec(["python", "-u", "/w/wan_i2v.py"], { stdout: "pipe", stderr: "pipe" });
      let duoiLoi = "";
      const docLoi = (async () => {
        const r = p.stderr.getReader();
        for (;;) {
          const { value, done } = await r.read();
          if (done) break;
          duoiLoi = (duoiLoi + String(value)).slice(-3000);
        }
      })();
      const r = p.stdout.getReader();
      let dem = "";
      for (;;) {
        const { value, done } = await r.read();
        if (done) break;
        dem += String(value);
        let i: number;
        while ((i = dem.indexOf("\n")) >= 0) {
          const dong = dem.slice(0, i).trim();
          dem = dem.slice(i + 1);
          await this.xuLyDong(dong, lam, sb, tam, conCho, "modal", baoDoi);
        }
      }
      await docLoi.catch(() => undefined);
      await p.wait();
      for (const id of conCho) {
        const c = lam.find((x) => x.id === id)!;
        chuyenDuPhong(c, `Modal không ra video${duoiLoi ? `: ${duoiLoi.slice(-300)}` : ""}`);
      }
    } catch (e) {
      this.loiGanNhat = (e as Error).message;
      for (const id of conCho) chuyenDuPhong(lam.find((x) => x.id === id)!, `Modal lỗi: ${(e as Error).message.slice(0, 300)}`);
    } finally {
      await sb.terminate().catch(() => undefined);
      const giay = (Date.now() - t0) / 1000;
      congTien(giay * GIA_GPU);
      ghiNhatKy(`Modal: máy H100 chạy ${Math.round(giay)} giây (ước ${(giay * GIA_GPU).toFixed(2)} USD), tháng này ước ${docTien().usd.toFixed(2)} USD`);
      this.dangChay = 0;
      fs.rmSync(tam, { recursive: true, force: true });
      mc.close();
      baoDoi();
    }
  }

  /** Ảnh sống có chiều sâu trên máy CPU của Modal (rẻ, khoảng 0,5 USD mỗi giờ máy). */
  async chayAnhSong(ds: CanhAi[], baoDoi: () => void): Promise<void> {
    if (!ds.length) return;
    const mc = await this.khach();
    const app = await mc.apps.fromName(TEN_APP, { createIfMissing: true });
    const tam = path.join(duongDan.tam(), `anhsong-${Date.now()}`);
    fs.mkdirSync(tam, { recursive: true });
    for (const c of ds) {
      c.trangThai = "dang";
      luuCanh(c, "Ảnh sống: chạy trên máy CPU của Modal");
    }
    this.dangChay += ds.length;
    baoDoi();
    const anh = mc.images
      .fromRegistry("python:3.11-slim")
      .dockerfileCommands([
        "RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg git curl libgl1 libglib2.0-0 && rm -rf /var/lib/apt/lists/*",
        "RUN pip install --no-cache-dir --index-url https://download.pytorch.org/whl/cpu torch torchvision",
        "RUN pip install --no-cache-dir timm==0.6.13 opencv-python-headless numpy",
        "RUN mkdir -p /opt/anh-song/w && git clone -q https://github.com/isl-org/MiDaS.git /opt/anh-song/MiDaS && curl -sL -o /opt/anh-song/w/dpt_hybrid_384.pt https://github.com/isl-org/MiDaS/releases/download/v3/dpt_hybrid_384.pt",
      ]);
    const jobs = ds.map((c) => ({
      id: c.id,
      anh: `/w/anh/${c.id}${path.extname(c.anh ?? ".jpg") || ".jpg"}`,
      giay: Math.max(2, Math.min(20, c.giay || 8)),
      kieu: c.tuyChon?.kieu ?? "day_lia",
      huong: c.tuyChon?.huong ?? 1,
      suong: c.tuyChon?.suong ?? 0,
      lua: !!c.tuyChon?.lua,
      bui: !!c.tuyChon?.bui,
    }));
    fs.writeFileSync(path.join(tam, "jobs.json"), JSON.stringify({ jobs }), "utf8");
    fs.writeFileSync(path.join(tam, "anh_song.py"), ANH_SONG_PY, "utf8");
    fs.writeFileSync(path.join(tam, "lo.py"), LO_ANH_SONG_PY, "utf8");
    const t0 = Date.now();
    const sb = await mc.sandboxes.create(app, anh, { cpu: 8, memoryMiB: 16384, timeoutMs: 2 * 3600e3 });
    const conCho = new Set(ds.map((c) => c.id));
    try {
      await (await sb.exec(["mkdir", "-p", "/w/anh", "/w/out"])).wait();
      for (const f of ["jobs.json", "anh_song.py", "lo.py"]) await sb.filesystem.copyFromLocal(path.join(tam, f), `/w/${f}`);
      for (const c of ds) await sb.filesystem.copyFromLocal(c.anh!, `/w/anh/${c.id}${path.extname(c.anh!) || ".jpg"}`);
      const p = await sb.exec(["python", "-u", "/w/lo.py"], { stdout: "pipe", stderr: "pipe" });
      const r = p.stdout.getReader();
      let dem = "";
      const docLoi = p.stderr.readText().catch(() => "");
      for (;;) {
        const { value, done } = await r.read();
        if (done) break;
        dem += String(value);
        let i: number;
        while ((i = dem.indexOf("\n")) >= 0) {
          const dong = dem.slice(0, i).trim();
          dem = dem.slice(i + 1);
          await this.xuLyDong(dong, ds, sb, tam, conCho, "anh-song", baoDoi);
        }
      }
      const loi = await docLoi;
      await p.wait();
      for (const id of conCho) chuyenDuPhong(ds.find((x) => x.id === id)!, `ảnh sống không ra video ${loi.slice(-200)}`);
    } catch (e) {
      for (const id of conCho) chuyenDuPhong(ds.find((x) => x.id === id)!, `ảnh sống lỗi: ${(e as Error).message.slice(0, 300)}`);
      throw e;
    } finally {
      await sb.terminate().catch(() => undefined);
      congTien(((Date.now() - t0) / 1000) * GIA_CPU);
      this.dangChay = Math.max(0, this.dangChay - ds.length);
      fs.rmSync(tam, { recursive: true, force: true });
      mc.close();
      baoDoi();
    }
  }

  private async xuLyDong(
    dong: string,
    ds: CanhAi[],
    sb: { filesystem: { copyToLocal(a: string, b: string): Promise<void> } },
    tam: string,
    conCho: Set<string>,
    tram: "modal" | "anh-song",
    baoDoi: () => void,
  ): Promise<void> {
    if (!dong) return;
    const [lenh, id, ...con] = dong.split(/\s+/);
    const c = ds.find((x) => x.id === id);
    if (lenh === "NAP_XONG") {
      for (const x of ds) if (conCho.has(x.id)) luuCanh(x, `Modal: nạp mô hình xong sau ${id} giây`);
    } else if (lenh === "BAT_DAU" && c) {
      luuCanh(c, `${tram}: đang tạo (${con.join(" ")})`);
    } else if (lenh === "XONG" && c) {
      const tamTep = path.join(tam, `${id}.mp4`);
      try {
        await sb.filesystem.copyToLocal(`/w/out/${id}.mp4`, tamTep);
        const dich = tenVideoMoi(c, tram);
        chuyenTep(tamTep, dich);
        const d = await doVideo(dich);
        const tg = await tamGhep(dich, d.giay, dich.replace(/\.mp4$/, "_4khung.jpg"));
        const cd = tram === "modal" ? ` (${c.tuyChon?.che_do ?? "nhanh"})` : "";
        themKetQua(c, { tep: dich, tram, moHinh: MO_HINH_TRAM[tram] + cd, ...d, tamGhep: tg, luc: bayGio(), ghiChu: `${con[0] ?? "?"} giây máy` });
        conCho.delete(id);
      } catch (e) {
        ghiNhatKy(`[${id}] lấy video từ Modal lỗi: ${(e as Error).message}`);
      }
      baoDoi();
    } else if (lenh === "LOI" && c) {
      conCho.delete(id);
      chuyenDuPhong(c, `${tram}: ${con.join(" ").slice(0, 300)}`);
      baoDoi();
    } else if (lenh === "DUNG_NGAN_SACH") {
      ghiNhatKy(`Modal dừng vì ngân sách sau ${id} giây`);
    }
  }
}
