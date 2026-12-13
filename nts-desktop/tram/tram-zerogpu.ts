// Trạm Hugging Face ZeroGPU: Space Wan 2.2 I2V 14B Lightning (zerogpu-aoti/wan2-2-fp8da-aoti-faster, Apache 2.0).
// Nối bằng cửa sổ đăng nhập Hugging Face ngay trong app (đăng nhập một lần, phiên lưu riêng của app).
// Mỗi lượt: lấy mã ZeroGPU của phiên (như trang Hugging Face làm cho khung Space), tải ảnh khung đầu lên Space,
// xếp hàng, chờ xong, tải video. Tài khoản miễn phí khoảng 3 lượt mỗi ngày (tính lại sau 24 giờ).
import { BrowserWindow, session } from "electron";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { doVideo, tamGhep, thuAnh } from "./ffmpeg";
import { bayGio, chuyenDuPhong, docJson, duongDan, ghiJson, ghiNhatKy, gioVN, luuCanh, tenVideoMoi, themKetQua } from "./kho";
import { MO_HINH_TRAM, type CanhAi } from "./kieu";

const PHAN = "persist:nts-hf";
const UA_CHROME = `Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${process.versions.chrome} Safari/537.36`;
const SPACES = ["zerogpu-aoti/wan2-2-fp8da-aoti-faster", "r3gm/wan2-2-fp8da-aoti-preview"];
const CAM_MAC_DINH =
  "色调艳丽, 过曝, 静态, 细节模糊不清, 字幕, 风格, 作品, 画作, 画面, 静止, 整体发灰, 最差质量, 低质量, JPEG压缩残留, 丑陋的, 残缺的, 杂乱的背景, text, watermark";

interface LuotZg {
  lan: number[];
  hetDen?: number;
}

function tepLuot(): string {
  return path.join(path.dirname(duongDan.tram()), "zerogpu.json");
}

export class TramZeroGpu {
  loiGanNhat: string | undefined;
  dangChay = 0;
  private cuaSo: BrowserWindow | null = null;
  private tenNguoi: string | null = null;

  private daDatUa = false;

  /** Phiên riêng của app cho Hugging Face. Xưng là Chrome thường: tường lửa CloudFront của Hugging Face chặn (403)
   *  trang đăng nhập khi thấy chữ "Electron" và tên app trong user agent (gặp 13/12/2026 17h04). */
  private ses() {
    const s = session.fromPartition(PHAN);
    if (!this.daDatUa) {
      s.setUserAgent(UA_CHROME);
      this.daDatUa = true;
    }
    return s;
  }

  luot(): LuotZg {
    const l = docJson<LuotZg>(tepLuot()) ?? { lan: [] };
    l.lan = l.lan.filter((t) => Date.now() - t < 24 * 3600e3);
    if (l.hetDen && l.hetDen < Date.now()) delete l.hetDen;
    return l;
  }
  private ghiLuot(l: LuotZg): void {
    ghiJson(tepLuot(), l);
  }
  hetLuot(): boolean {
    const l = this.luot();
    return !!l.hetDen || l.lan.length >= 4;
  }
  moTaLuot(): string {
    const l = this.luot();
    if (l.hetDen) return `hết lượt đến ${gioVN(new Date(l.hetDen)).slice(6, 11)} ngày ${gioVN(new Date(l.hetDen)).slice(0, 5)}`;
    return `${l.lan.length} lượt trong 24 giờ qua (khoảng 3 lượt/ngày)`;
  }

  private nhoNoi: { co: boolean; luc: number } | null = null;

  /** Đã đăng nhập Hugging Face trong app chưa (hỏi máy chủ, nhớ 5 phút cho đỡ gọi nhiều). */
  async daNoi(hoiLai = false): Promise<boolean> {
    if (!hoiLai && this.nhoNoi && Date.now() - this.nhoNoi.luc < 5 * 60e3) return this.nhoNoi.co;
    let co = false;
    try {
      const r = await this.ses().fetch("https://huggingface.co/api/whoami-v2");
      if (r.ok) {
        const j = (await r.json()) as { name?: string };
        this.tenNguoi = j.name ?? null;
        co = !!j.name;
      }
    } catch {
      co = this.nhoNoi?.co ?? false;
    }
    this.nhoNoi = { co, luc: Date.now() };
    return co;
  }

  ten(): string {
    return this.tenNguoi ?? "";
  }

  /** Mở cửa sổ đăng nhập Hugging Face (chỉ một lần; phiên lưu trong app). */
  async batDauNoi(baoDoi: () => void): Promise<void> {
    if (this.cuaSo && !this.cuaSo.isDestroyed()) {
      this.cuaSo.focus();
      return;
    }
    this.ses();
    const w = new BrowserWindow({
      width: 560, height: 780, title: "Đăng nhập Hugging Face cho NTS Dựng Phim", autoHideMenuBar: true,
      webPreferences: { partition: PHAN, contextIsolation: true, sandbox: true, nodeIntegration: false },
    });
    this.cuaSo = w;
    w.webContents.setUserAgent(UA_CHROME);
    const kiem = async () => {
      if (await this.daNoi(true)) {
        ghiNhatKy(`ZeroGPU: đã đăng nhập Hugging Face (${this.tenNguoi})`);
        if (!w.isDestroyed()) w.close();
        baoDoi();
      }
    };
    w.webContents.on("did-navigate", () => void kiem());
    w.webContents.on("did-navigate-in-page", () => void kiem());
    w.on("closed", () => {
      this.cuaSo = null;
      baoDoi();
    });
    await w.loadURL("https://huggingface.co/login?next=%2Fsettings%2Fprofile", { userAgent: UA_CHROME });
  }

  async ngat(): Promise<void> {
    await this.ses().clearStorageData();
    this.tenNguoi = null;
    this.nhoNoi = null;
  }

  /** Chạy một cảnh (ảnh khung đầu → video 5 giây 832x480). Lỗi hạn mức thì ghi hết lượt và báo lỗi. */
  async chayMot(c: CanhAi, baoDoi: () => void): Promise<void> {
    const ses = this.ses();
    c.trangThai = "dang";
    luuCanh(c, "ZeroGPU: gửi Space");
    this.dangChay = 1;
    baoDoi();
    const tam = path.join(duongDan.tam(), `zg-${Date.now()}`);
    fs.mkdirSync(tam, { recursive: true });
    const l = this.luot();
    try {
      let loiCuoi = "";
      for (const space of SPACES) {
        try {
          const tep = await this.mot(space, c, tam);
          l.lan.push(Date.now());
          this.ghiLuot(l);
          const dich = tenVideoMoi(c, "zerogpu");
          fs.renameSync(tep, dich);
          const d = await doVideo(dich);
          const tg = await tamGhep(dich, d.giay, dich.replace(/\.mp4$/, "_4khung.jpg"));
          themKetQua(c, { tep: dich, tram: "zerogpu", moHinh: `${MO_HINH_TRAM.zerogpu} (${space})`, ...d, tamGhep: tg, luc: bayGio() });
          return;
        } catch (e) {
          loiCuoi = (e as Error).message;
          if (/quota|exceeded|GPU limit|đăng nhập/i.test(loiCuoi)) {
            l.lan.push(Date.now());
            l.hetDen = (l.lan[0] ?? Date.now()) + 24 * 3600e3;
            this.ghiLuot(l);
            break;
          }
          ghiNhatKy(`[${c.id}] Space ${space} lỗi: ${loiCuoi}`);
        }
      }
      this.loiGanNhat = loiCuoi;
      chuyenDuPhong(c, `ZeroGPU: ${loiCuoi.slice(0, 300)}`);
    } finally {
      this.dangChay = 0;
      fs.rmSync(tam, { recursive: true, force: true });
      baoDoi();
      void ses;
    }
  }

  private async mot(space: string, c: CanhAi, tam: string): Promise<string> {
    const ses = this.ses();
    const jr = await ses.fetch(`https://huggingface.co/api/spaces/${space}/jwt?expires_in=600&billing_details=true&encrypted=true`);
    if (jr.status === 401) throw new Error("chưa đăng nhập Hugging Face trong app");
    if (!jr.ok) throw new Error(`lấy mã ZeroGPU: HTTP ${jr.status}`);
    const j = (await jr.json()) as { encryptedToken?: { keyId: string; encrypted: string } };
    if (!j.encryptedToken) throw new Error("Hugging Face không cấp mã ZeroGPU");
    const H = { "X-ZeroGPU-Token": `${j.encryptedToken.keyId}:${j.encryptedToken.encrypted}` };
    let host = `https://${space.replace("/", "-").replace(/[._]/g, "-").toLowerCase()}.hf.space`;
    try {
      const hr = await ses.fetch(`https://huggingface.co/api/spaces/${space}/host`);
      if (hr.ok) host = ((await hr.json()) as { host?: string }).host ?? host;
    } catch {
      // dùng tên tính sẵn
    }
    // tải ảnh lên Space (ảnh thu về 1344 cạnh dài cho nhẹ)
    const anh = await thuAnh(c.anh!, path.join(tam, "khung.jpg"));
    const ranh = `----nts${crypto.randomBytes(8).toString("hex")}`;
    const than = Buffer.concat([
      Buffer.from(`--${ranh}\r\nContent-Disposition: form-data; name="files"; filename="${c.id}.jpg"\r\nContent-Type: image/jpeg\r\n\r\n`),
      fs.readFileSync(anh),
      Buffer.from(`\r\n--${ranh}--\r\n`),
    ]);
    const up = await ses.fetch(`${host}/gradio_api/upload`, {
      method: "POST", headers: { "Content-Type": `multipart/form-data; boundary=${ranh}` }, body: than,
    });
    if (!up.ok) throw new Error(`tải ảnh lên Space: HTTP ${up.status}`);
    const duong = ((await up.json()) as string[])[0];
    const img = { path: duong, meta: { _type: "gradio.FileData" }, orig_name: `${c.id}.jpg` };
    const sh = crypto.randomBytes(6).toString("hex");
    const giay = Math.max(1, Math.min(5, c.giay || 5));
    const buoc = Number(c.tuyChon?.steps ?? 6);
    const seed = c.seed ?? 42 + c.lanThu * 7;
    // thứ tự đầu vào /generate_video: ảnh, lệnh, số bước, lệnh cấm, số giây, guidance, guidance_2, seed, seed ngẫu nhiên
    const jn = await ses.fetch(`${host}/gradio_api/queue/join`, {
      method: "POST",
      headers: { ...H, "Content-Type": "application/json" },
      body: JSON.stringify({ data: [img, c.prompt, buoc, c.neg ? `${CAM_MAC_DINH}, ${c.neg}` : CAM_MAC_DINH, giay, 1, 1, seed, false], fn_index: 0, session_hash: sh, trigger_id: null }),
    });
    if (!jn.ok) throw new Error(`xếp hàng Space: HTTP ${jn.status} ${(await jn.text()).slice(0, 200)}`);
    const sr = await ses.fetch(`${host}/gradio_api/queue/data?session_hash=${sh}`, { headers: H });
    if (!sr.ok || !sr.body) throw new Error(`đọc hàng Space: HTTP ${sr.status}`);
    const rd = sr.body.getReader();
    const dec = new TextDecoder();
    let buf = "";
    let ket: { success?: boolean; output?: { data?: unknown[]; error?: string } } | null = null;
    const het = Date.now() + 20 * 60e3;
    while (!ket && Date.now() < het) {
      const { value, done } = await rd.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      let i: number;
      while ((i = buf.indexOf("\n\n")) >= 0) {
        const dong = buf.slice(0, i).replace(/^data:\s*/, "");
        buf = buf.slice(i + 2);
        try {
          const o = JSON.parse(dong) as { msg?: string; rank?: number; success?: boolean; output?: { data?: unknown[]; error?: string } };
          if (o.msg === "estimation" && typeof o.rank === "number") luuCanh(c, `ZeroGPU: xếp hàng thứ ${o.rank + 1}`);
          if (o.msg === "process_completed") ket = o;
        } catch {
          // dòng chưa trọn
        }
      }
    }
    await rd.cancel().catch(() => undefined);
    if (!ket) throw new Error("Space không trả kết quả trong 20 phút");
    if (!ket.success) throw new Error(`Space báo lỗi: ${ket.output?.error ?? "không rõ"}`);
    const d0 = (ket.output?.data ?? [])[0] as { url?: string; path?: string; video?: { url?: string; path?: string } } | undefined;
    const url = d0?.url ?? d0?.video?.url ?? (d0?.path || d0?.video?.path ? `${host}/gradio_api/file=${d0?.path ?? d0?.video?.path}` : "");
    if (!url) throw new Error("Space không trả video");
    const vr = await ses.fetch(url, { headers: H });
    if (!vr.ok) throw new Error(`tải video Space: HTTP ${vr.status}`);
    const ra = path.join(tam, `${c.id}.mp4`);
    fs.writeFileSync(ra, Buffer.from(await vr.arrayBuffer()));
    return ra;
  }
}
