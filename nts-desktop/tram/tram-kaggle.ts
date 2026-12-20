// Trạm Kaggle: app tự nối tài khoản Kaggle (đăng nhập OAuth như lệnh "kaggle auth login", trả về máy này qua
// http://localhost), hoặc nhận tệp kaggle.json tải về thư mục Tải về. Mỗi lô: đẩy một phiên bản sổ
// "nts-tram-canh-gpu" (GPU T4 x2, có Internet) chứa tệp việc, Kaggle xếp hàng rồi tự chạy thu_fastwan.sh của xưởng;
// app hỏi trạng thái 10 phút một lần, xong thì tải Output về kho.
import { app, net, shell } from "electron";
import crypto from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { getKeyStore } from "../ipc/keychain";
import { doVideo, tamGhep } from "./ffmpeg";
import { bayGio, chuyenDuPhong, docJson, duongDan, ghiJson, ghiNhatKy, layCanh, luuCanh, tenVideoMoi, themKetQua } from "./kho";
import { MO_HINH_TRAM, type CanhAi } from "./kieu";

const API = "https://api.kaggle.com/v1";
const KHOA_REFRESH = "nts-kaggle-refresh";
const KHOA_APIKEY = "nts-kaggle-apikey";
const SLUG_SO = "nts-tram-canh-gpu";
const NGUON_SH = "https://raw.githubusercontent.com/toannguyen210579-web/tro-ly-so-giao-vien/canh-ai-kaggle/kaggle-gpu/thu_fastwan.sh";

interface LoKaggle {
  lo: string;
  ids: string[];
  phienBan?: number;
  gui: string;
  trangThai?: string;
  lanHoi?: string;
}
interface TrangThaiKaggle {
  nguoiDung?: string;
  lo?: LoKaggle;
}

function tepTT(): string {
  return path.join(path.dirname(duongDan.tram()), "kaggle.json");
}

async function goi<T>(dich: string, than: unknown, xacThuc?: string): Promise<T> {
  const r = await net.fetch(`${API}/${dich}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "User-Agent": "nts-dung-phim", ...(xacThuc ? { Authorization: xacThuc } : {}) },
    body: JSON.stringify(than ?? {}),
  });
  const chu = await r.text();
  let j: Record<string, unknown> = {};
  try {
    j = JSON.parse(chu);
  } catch {
    // không phải JSON
  }
  if (!r.ok || (typeof j.code === "number" && j.code >= 400)) {
    throw new Error(`Kaggle ${dich}: ${r.status} ${String(j.message ?? chu).slice(0, 300)}`);
  }
  return j as T;
}

export class TramKaggle {
  choBam: string | undefined;
  loiGanNhat: string | undefined;
  private maTruyCap: { ma: string; het: number } | null = null;
  private daNoiNho: boolean | null = null;
  private may: http.Server | null = null;

  trangThai(): TrangThaiKaggle {
    return docJson<TrangThaiKaggle>(tepTT()) ?? {};
  }
  private luuTT(t: TrangThaiKaggle): void {
    ghiJson(tepTT(), t);
  }

  async daNoi(): Promise<boolean> {
    if (this.daNoiNho !== null) return this.daNoiNho;
    const ks = getKeyStore();
    this.daNoiNho = !!((await ks.get(KHOA_REFRESH).catch(() => null)) || (await ks.get(KHOA_APIKEY).catch(() => null)));
    return this.daNoiNho;
  }

  async ngat(): Promise<void> {
    await getKeyStore().delete(KHOA_REFRESH);
    await getKeyStore().delete(KHOA_APIKEY);
    this.maTruyCap = null;
    this.daNoiNho = false;
  }

  /** Đầu mục Authorization: mã truy cập OAuth (làm mới khi gần hết hạn) hoặc khóa kaggle.json. */
  private async xacThuc(): Promise<string> {
    const ks = getKeyStore();
    const refresh = await ks.get(KHOA_REFRESH);
    if (refresh) {
      if (this.maTruyCap && this.maTruyCap.het > Date.now() + 60e3) return `Bearer ${this.maTruyCap.ma}`;
      const r = await goi<{ token?: string; expiresIn?: number; userName?: string }>(
        "users.AccountService/GenerateAccessToken",
        { refreshToken: refresh },
      );
      if (!r.token) throw new Error("Kaggle không cấp mã truy cập (đăng nhập lại)");
      this.maTruyCap = { ma: r.token, het: Date.now() + (r.expiresIn ?? 3600) * 1000 };
      if (r.userName) this.luuTT({ ...this.trangThai(), nguoiDung: r.userName });
      return `Bearer ${r.token}`;
    }
    const k = await ks.get(KHOA_APIKEY);
    if (k) {
      const { username, key } = JSON.parse(k) as { username: string; key: string };
      return `Basic ${Buffer.from(`${username}:${key}`).toString("base64")}`;
    }
    throw new Error("Kaggle chưa nối");
  }

  /** Đăng nhập OAuth: mở trang Kaggle, nhận mã ở http://localhost:<cổng> trên chính máy này. */
  async batDauNoi(baoDoi: () => void): Promise<string> {
    if (this.may && this.choBam) return this.choBam;
    const xacMinh = crypto.randomBytes(48).toString("base64url");
    const thachThuc = crypto.createHash("sha256").update(xacMinh).digest("base64url");
    const state = crypto.randomUUID();
    // cổng 8000–9000 như lệnh "kaggle auth login" (Kaggle chỉ chấp nhận trả về localhost)
    const may = http.createServer();
    let cong = 0;
    for (let thu = 0; thu < 20 && !cong; thu++) {
      const c = 8000 + Math.floor(Math.random() * 1000);
      cong = await new Promise<number>((ok) => {
        may.once("error", () => ok(0));
        may.listen(c, "127.0.0.1", () => ok(c));
      });
    }
    if (!cong) throw new Error("không mở được cổng nhận mã trên máy");
    const ve = `http://localhost:${cong}`;
    const url =
      "https://www.kaggle.com/api/v1/oauth2/authorize?" +
      new URLSearchParams({
        response_type: "code", client_id: "kagglesdk", redirect_uri: ve, scope: "resources.admin:*", state,
        code_challenge: thachThuc, code_challenge_method: "S256", response_mode: "query",
      }).toString();
    this.may = may;
    this.choBam = url;
    fs.writeFileSync(duongDan.ketNoi(), `Kaggle: ${url}\n`, "utf8");
    const xong = () => {
      clearTimeout(hen);
      may.close();
      this.may = null;
      this.choBam = undefined;
      try {
        fs.unlinkSync(duongDan.ketNoi());
      } catch {
        // không có
      }
      baoDoi();
    };
    const hen = setTimeout(() => {
      this.loiGanNhat = "Hết 15 phút chưa bấm Cho phép trên Kaggle";
      xong();
    }, 15 * 60e3);
    may.on("request", (req, res) => {
      const u = new URL(req.url ?? "/", ve);
      const code = u.searchParams.get("code");
      if (!code || u.searchParams.get("state") !== state) {
        res.writeHead(400, { "Content-Type": "text/html; charset=utf-8" }).end("<h2>Chưa nối được Kaggle.</h2>");
        return;
      }
      void (async () => {
        try {
          const r = await goi<{ refreshToken?: string; accessToken?: string; expiresIn?: number; username?: string }>(
            "security.OAuthService/ExchangeOAuthToken",
            { code, codeVerifier: xacMinh, grantType: "authorization_code" },
          );
          if (!r.refreshToken) throw new Error("Kaggle không trả mã làm mới");
          await getKeyStore().set(KHOA_REFRESH, r.refreshToken);
          if (r.accessToken) this.maTruyCap = { ma: r.accessToken, het: Date.now() + (r.expiresIn ?? 3600) * 1000 };
          this.daNoiNho = true;
          this.luuTT({ ...this.trangThai(), nguoiDung: r.username });
          ghiNhatKy(`Kaggle: đã nối (${r.username ?? "?"})`);
          res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" })
            .end("<h2>NTS Dựng Phim đã nối Kaggle. Đóng thẻ này được rồi.</h2>");
        } catch (e) {
          this.loiGanNhat = (e as Error).message;
          res.writeHead(500, { "Content-Type": "text/html; charset=utf-8" }).end(`<h2>Lỗi: ${(e as Error).message}</h2>`);
        } finally {
          xong();
        }
      })();
    });
    ghiNhatKy(`Kaggle: chờ bấm Cho phép ở ${url}`);
    void shell.openExternal(url);
    baoDoi();
    return url;
  }

  /** Có tệp kaggle.json (Kaggle → Settings → Create Legacy API Key) trong Tải về thì cất vào kho khóa rồi xóa tệp. */
  async nhanKaggleJson(): Promise<boolean> {
    let thu = "";
    try {
      thu = app.getPath("downloads");
    } catch {
      return false;
    }
    for (const f of fs.readdirSync(thu)) {
      if (!/^kaggle( \(\d+\))?\.json$/i.test(f)) continue;
      const tep = path.join(thu, f);
      try {
        const j = JSON.parse(fs.readFileSync(tep, "utf8")) as { username?: string; key?: string };
        if (j.username && j.key) {
          await getKeyStore().set(KHOA_APIKEY, JSON.stringify({ username: j.username, key: j.key }));
          this.daNoiNho = true;
          this.luuTT({ ...this.trangThai(), nguoiDung: j.username });
          fs.unlinkSync(tep);
          ghiNhatKy(`Kaggle: nhận khóa từ ${f} (${j.username}), đã xóa tệp`);
          return true;
        }
      } catch {
        // tệp khác
      }
    }
    return false;
  }

  private async nguoiDung(): Promise<string> {
    const t = this.trangThai();
    if (t.nguoiDung) return t.nguoiDung;
    await this.xacThuc();
    const t2 = this.trangThai();
    if (!t2.nguoiDung) throw new Error("chưa biết tên người dùng Kaggle");
    return t2.nguoiDung;
  }

  dangCoLo(): boolean {
    return !!this.trangThai().lo;
  }

  /** 20/12/2026: lô gửi 13/12 nằm "xếp hàng" mãi (app thôi hỏi từ 16/12, không ai biết). Lô chưa chạy (QUEUED hoặc chưa
   * hỏi được) quá 48 giờ từ lúc gửi thì coi là hỏng: bỏ lô, cảnh chuyển trạm dự phòng (không có thì "hỏng"), ghi nhật ký.
   * Lô đang RUNNING thì để yên (Kaggle tự tắt phiên sau 12 giờ, lần hỏi sau sẽ thấy ERROR hoặc COMPLETE). */
  boLoQuaHan(baoDoi: () => void, gioToiDa = 48): boolean {
    const t = this.trangThai();
    const lo = t.lo;
    if (!lo) return false;
    const gio = (Date.now() - Date.parse(lo.gui)) / 3600e3;
    const tt = (lo.trangThai ?? "QUEUED").toUpperCase();
    if (!(gio > gioToiDa) || tt.includes("RUNNING")) return false;
    for (const id of lo.ids) {
      const c = layCanh(id);
      if (c && c.trangThai === "dang") chuyenDuPhong(c, `Kaggle lô ${lo.lo} ${tt.toLowerCase()} quá ${gioToiDa} giờ, bỏ lô`);
    }
    ghiNhatKy(`Kaggle: bỏ lô ${lo.lo} (${lo.ids.length} cảnh) vì ${tt.toLowerCase()} ${gio.toFixed(0)} giờ từ lúc gửi, lần hỏi cuối ${lo.lanHoi ?? "chưa có"}`);
    delete t.lo;
    this.luuTT(t);
    baoDoi();
    return true;
  }

  moTaLo(): string {
    const lo = this.trangThai().lo;
    if (!lo) return "";
    const tt = (lo.trangThai ?? "?").toLowerCase();
    const viet = tt.includes("queued") ? "đang xếp hàng" : tt.includes("running") ? "đang chạy" : tt;
    const gio = ((Date.now() - Date.parse(lo.gui)) / 3600e3).toFixed(1);
    return `Lô ${lo.lo}: ${lo.ids.length} cảnh, ${viet} (${gio} giờ từ lúc gửi)`;
  }

  /** Gửi một lô: đẩy phiên bản sổ mới có tệp việc FastWan (chữ → video). */
  async guiLo(ds: CanhAi[], baoDoi: () => void): Promise<void> {
    if (!ds.length || this.dangCoLo()) return;
    const ten = await this.nguoiDung();
    const lo = `app${new Date(Date.now() + 7 * 3600e3).toISOString().slice(2, 16).replace(/[-:T]/g, "")}`;
    const md = ds[0].tuyChon ?? {};
    const viec = {
      style: "",
      neg: ds[0].neg ?? "",
      w: Number(md.w ?? 1280),
      h: Number(md.h ?? 704),
      frames: Number(md.frames ?? 121),
      steps: Number(md.steps ?? 40),
      guidance: Number(md.guidance ?? 5.0),
      jobs: ds.map((c) => ({ id: c.id, prompt: c.prompt, seed: c.seed ?? 1 + c.lanThu * 7, ...(c.neg ? { neg: c.neg } : {}) })),
    };
    const o =
      "import os\n" +
      "os.makedirs('/kaggle/working', exist_ok=True)\n" +
      `open('/kaggle/working/jobs_${lo}.json', 'w').write(${JSON.stringify(JSON.stringify(viec))})\n` +
      `!curl -sL ${NGUON_SH} | LO=${lo} bash\n`;
    const so = {
      metadata: { kernelspec: { display_name: "Python 3", language: "python", name: "python3" }, language_info: { name: "python" } },
      nbformat: 4,
      nbformat_minor: 4,
      cells: [{ cell_type: "code", execution_count: null, metadata: {}, outputs: [], source: o }],
    };
    const r = await goi<{ ref?: string; versionNumber?: number; error?: string; url?: string }>(
      "kernels.KernelsApiService/SaveKernel",
      {
        slug: `${ten}/${SLUG_SO}`, newTitle: SLUG_SO, text: JSON.stringify(so), language: "python", kernelType: "notebook",
        isPrivate: true, enableGpu: true, enableInternet: true, machineShape: "NvidiaTeslaT4",
      },
      await this.xacThuc(),
    );
    if (r.error) throw new Error(`Kaggle không nhận sổ: ${r.error}`);
    this.luuTT({ ...this.trangThai(), lo: { lo, ids: ds.map((c) => c.id), phienBan: r.versionNumber, gui: bayGio(), trangThai: "QUEUED" } });
    for (const c of ds) {
      c.trangThai = "dang";
      luuCanh(c, `Kaggle: gửi lô ${lo} (phiên bản ${r.versionNumber ?? "?"}), chờ xếp hàng`);
    }
    baoDoi();
  }

  /** Hỏi trạng thái lô đang chạy; xong thì tải video về. */
  async hoiLo(baoDoi: () => void): Promise<void> {
    const tt = this.trangThai();
    const lo = tt.lo;
    if (!lo) return;
    const ten = await this.nguoiDung();
    const auth = await this.xacThuc();
    const s = await goi<{ status?: string; failureMessage?: string }>(
      "kernels.KernelsApiService/GetKernelSessionStatus", { userName: ten, kernelSlug: SLUG_SO }, auth,
    );
    // Kaggle trả JSON kiểu proto3: trạng thái QUEUED là giá trị 0 nên bị bỏ khỏi câu trả lời (trống = đang xếp hàng).
    // Chỉ coi là xong khi thấy COMPLETE, ERROR hoặc CANCEL.
    const st = String(s.status ?? "").toUpperCase() || "QUEUED";
    lo.trangThai = st;
    lo.lanHoi = bayGio();
    this.luuTT({ ...this.trangThai(), lo });
    if (!/COMPLETE|ERROR|CANCEL/.test(st)) {
      baoDoi();
      return;
    }
    // xong (hay hỏng): lấy danh sách tệp ra
    const tam = path.join(duongDan.tam(), `kaggle-${lo.lo}`);
    fs.mkdirSync(tam, { recursive: true });
    const conCho = new Set(lo.ids);
    let trang: string | undefined;
    do {
      const o = await goi<{ files?: { url?: string; fileName?: string }[]; nextPageToken?: string }>(
        "kernels.KernelsApiService/ListKernelSessionOutput",
        { userName: ten, kernelSlug: SLUG_SO, pageSize: 200, ...(trang ? { pageToken: trang } : {}) },
        auth,
      );
      for (const f of o.files ?? []) {
        const tenTep = path.basename(f.fileName ?? "");
        const m = /^(.+)\.mp4$/i.exec(tenTep);
        if (!m || !f.url || !conCho.has(m[1])) continue;
        const c = layCanh(m[1]);
        if (!c) continue;
        try {
          let r = await net.fetch(f.url);
          if (r.status === 401 || r.status === 403) r = await net.fetch(f.url, { headers: { Authorization: auth } });
          if (!r.ok) throw new Error(`HTTP ${r.status}`);
          const tamTep = path.join(tam, tenTep);
          fs.writeFileSync(tamTep, Buffer.from(await r.arrayBuffer()));
          const dich = tenVideoMoi(c, "kaggle");
          fs.renameSync(tamTep, dich);
          const d = await doVideo(dich);
          const tg = await tamGhep(dich, d.giay, dich.replace(/\.mp4$/, "_4khung.jpg"));
          themKetQua(c, { tep: dich, tram: "kaggle", moHinh: MO_HINH_TRAM.kaggle, ...d, tamGhep: tg, luc: bayGio(), ghiChu: `lô ${lo.lo}` });
          conCho.delete(m[1]);
        } catch (e) {
          ghiNhatKy(`[${m[1]}] tải video Kaggle lỗi: ${(e as Error).message}`);
        }
      }
      trang = o.nextPageToken || undefined;
    } while (trang);
    for (const id of conCho) {
      const c = layCanh(id);
      if (c && c.trangThai === "dang") chuyenDuPhong(c, `Kaggle lô ${lo.lo} ${st}${s.failureMessage ? `: ${s.failureMessage}` : ""} không ra video`);
    }
    ghiNhatKy(`Kaggle: lô ${lo.lo} ${st}, nhận ${lo.ids.length - conCho.size}/${lo.ids.length} video`);
    fs.rmSync(tam, { recursive: true, force: true });
    const t2 = this.trangThai();
    delete t2.lo;
    this.luuTT(t2);
    baoDoi();
  }
}
