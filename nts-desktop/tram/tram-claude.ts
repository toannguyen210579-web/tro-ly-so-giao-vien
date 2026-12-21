// Trợ lý Claude của NTS Dựng Phim (20/12/2026): gọi Claude API bằng khóa của tổ chức Claude Console đã nối với gói Max
// (100 USD tín dụng mỗi tháng), để app tự làm phần việc chữ và soát hình thay cho cuộc trò chuyện của xưởng:
//   - tự soát lịch sử mỗi video cảnh AI mới vào kho (6 khung trải đều cả đoạn);
//   - làm các việc soat-canh, dich, cau-lenh, tu-do mà xưởng thả vào thư mục viec\ (viec.ts chia việc).
// Khóa nằm trong kho khóa của app (không ghi ra tệp). Trần chi tiêu tự đặt (mặc định 90 USD/tháng dương lịch):
// chạm trần thì dừng, không gọi thêm. Mã riêng của Nguyen Toan Studio.
import { app, net } from "electron";
import fs from "node:fs";
import path from "node:path";
import { getKeyStore } from "../ipc/keychain";
import { chayFfmpeg, doVideo } from "./ffmpeg";
import { bayGio, docJson, dsCanh, ghiJson, ghiNhatKy, khoGoc, luuCanh, tenAnToan } from "./kho";
import type { CanhAi, KetQua, SoatClaude } from "./kieu";

const KHOA = "nts-claude-api";
const API = "https://api.anthropic.com/v1";
const PHIEN_BAN_API = "2023-06-01";

/** "nhanh" rẻ nhất (việc chữ đơn giản), "vua" soát hình, dịch, câu lệnh; "manh" khi cần suy luận kỹ. */
export const MO_HINH: Record<string, string> = {
  nhanh: "claude-haiku-5-5",
  vua: "claude-sonnet-5-5",
  manh: "claude-opus-5-5",
};

/** Giá USD mỗi triệu token: vào, ra, ghi bộ đệm 5 phút, đọc bộ đệm (trang giá Claude Platform, 12/2026). */
const GIA: Record<string, [number, number, number, number]> = {
  "claude-haiku-5-5": [0.1, 0.5, 0.125, 0.01],
  "claude-sonnet-5-5": [2, 10, 2.5, 0.1],
  "claude-opus-5-5": [4, 20, 5, 0.2],
};
const GIA_HAIKU_DAI: [number, number, number, number] = [0.5, 2.5, 0.625, 0.05];

interface Tien {
  thang: string;
  usd: number;
  tran: number;
  lan: number;
}

export interface KhoiNoiDung {
  type: "text" | "image";
  text?: string;
  source?: { type: "base64"; media_type: string; data: string };
}

const thangNay = () => new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 7);
const tepTien = () => path.join(khoGoc(), "claude-tien.json");

export function docTienClaude(): Tien {
  const t = docJson<Tien>(tepTien());
  const tran = t?.tran ?? 90;
  if (!t || t.thang !== thangNay()) return { thang: thangNay(), usd: 0, tran, lan: 0 };
  return { ...t, tran };
}

/** Thư mục việc giao app: D:\VIET NAM TIEU DIEM\APP NTS DUNG PHIM\viec (cạnh canh-ai, hang-dung). */
export function thuMucViec(): string {
  const g = path.join(path.dirname(khoGoc()), "viec");
  for (const d of ["", "xong", "da-lam", "loi", "tam", "dang"]) fs.mkdirSync(path.join(g, d), { recursive: true });
  return g;
}

/** Công cụ bắt buộc: Claude trả kết quả qua input của công cụ này, đúng khuôn JSON Schema. */
export interface CongCu {
  ten: string;
  moTa: string;
  khuon: Record<string, unknown>;
}

const MUC_SOAT = { type: "object", properties: { dat: { type: "boolean" }, ghi_chu: { type: "string" } }, required: ["dat", "ghi_chu"], additionalProperties: false };
const CONG_CU_SOAT: CongCu = {
  ten: "ghi_ket_qua_soat",
  moTa: "Ghi kết quả soát lịch sử một cảnh. Ghi chú viết tiếng Việt, ngắn.",
  khuon: {
    type: "object",
    properties: {
      dat: { type: "boolean", description: "true chỉ khi mọi mục đạt" },
      muc: {
        type: "object",
        properties: { kien_truc: MUC_SOAT, trang_phuc: MUC_SOAT, vat_chinh: MUC_SOAT, do_hien_dai: MUC_SOAT, meo_mo: MUC_SOAT, khop_loi_doc: MUC_SOAT },
        required: ["kien_truc", "trang_phuc", "vat_chinh", "do_hien_dai", "meo_mo", "khop_loi_doc"],
        additionalProperties: false,
      },
      khung_loi: { type: "array", items: { type: "integer" }, description: "số thứ tự khung có lỗi, từ 1" },
      dung_duoc_den_giay: { type: "number", description: "giây cuối còn dùng được; -1 nếu dùng được hết" },
      tom_tat: { type: "string", description: "một câu tiếng Việt" },
    },
    required: ["dat", "muc", "khung_loi", "dung_duoc_den_giay", "tom_tat"],
    additionalProperties: false,
  },
};
const CONG_CU_CAU_LENH: CongCu = {
  ten: "ghi_cau_lenh",
  moTa: "Ghi phần soát lịch sử (tiếng Việt) và câu lệnh tiếng Anh cho từng cảnh.",
  khuon: {
    type: "object",
    properties: {
      canh: {
        type: "array",
        items: {
          type: "object",
          properties: {
            so: { type: "string" },
            soat: {
              type: "object",
              properties: { kien_truc: { type: "string" }, trang_phuc: { type: "string" }, vat_chinh: { type: "string" }, can_kiem: { type: "string" } },
              required: ["kien_truc", "trang_phuc", "vat_chinh", "can_kiem"],
              additionalProperties: false,
            },
            anh_khung: { type: "string", description: "English prompt for the first-frame image" },
            chuyen_dong: { type: "string", description: "English motion prompt (camera, action, 8 seconds)" },
            cam: { type: "string", description: "English negative list" },
          },
          required: ["so", "soat", "anh_khung", "chuyen_dong", "cam"],
          additionalProperties: false,
        },
      },
    },
    required: ["canh"],
    additionalProperties: false,
  },
};

/** Các loại việc do Claude làm. */
export const VIEC_CLAUDE = ["soat-canh", "dich", "cau-lenh", "tu-do"];

function tachJson<T>(chu: string): T {
  const s = chu.replace(/^```(?:json)?\s*/m, "").replace(/```\s*$/m, "");
  const a = Math.min(...["{", "["].map((k) => (s.indexOf(k) < 0 ? Infinity : s.indexOf(k))));
  const b = Math.max(s.lastIndexOf("}"), s.lastIndexOf("]"));
  if (!Number.isFinite(a) || b < a) throw new Error("Claude không trả JSON");
  return JSON.parse(s.slice(a, b + 1)) as T;
}

const ngu = (ms: number) => new Promise((r) => setTimeout(r, ms));
const DUOI_ANH: Record<string, string> = { ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png", ".webp": "image/webp" };
const DUOI_VIDEO = [".mp4", ".mov", ".webm", ".mkv"];
const DUOI_CHU = [".txt", ".md", ".json", ".srt", ".py", ".csv", ".vtt"];

export class TramClaude {
  loiGanNhat?: string;
  private daNoiNho: boolean | null = null;

  async khoa(): Promise<string | null> {
    return (await getKeyStore().get(KHOA).catch(() => null)) || null;
  }

  async daNoi(): Promise<boolean> {
    if (this.daNoiNho === null) this.daNoiNho = !!(await this.khoa());
    return this.daNoiNho;
  }

  /** Kiểm khóa bằng một lần hỏi danh sách mô hình (không tốn tiền) rồi cất vào kho khóa. */
  async luuKhoa(k: string): Promise<{ ok: boolean; loi?: string }> {
    const khoa = String(k ?? "").replace(/["'\s]/g, "").replace(/^ANTHROPIC_API_KEY=/, "");
    if (!/^sk-ant-[A-Za-z0-9_-]{20,}$/.test(khoa)) return { ok: false, loi: "Khóa Claude API bắt đầu bằng sk-ant-" };
    try {
      const r = await net.fetch(`${API}/models?limit=1`, { headers: { "x-api-key": khoa, "anthropic-version": PHIEN_BAN_API } });
      if (r.status === 401) return { ok: false, loi: "Khóa không đúng hoặc đã bị xóa (401)" };
      if (!r.ok) return { ok: false, loi: `Claude API trả ${r.status}` };
    } catch (e) {
      return { ok: false, loi: `Không gọi được Claude API: ${(e as Error).message}` };
    }
    await getKeyStore().set(KHOA, khoa);
    this.daNoiNho = true;
    this.loiGanNhat = undefined;
    ghiNhatKy("Claude: đã lưu khóa API");
    return { ok: true };
  }

  async ngat(): Promise<void> {
    await getKeyStore().delete(KHOA).catch(() => undefined);
    this.daNoiNho = false;
    ghiNhatKy("Claude: đã xóa khóa API");
  }

  /** Tệp claude-api-key.txt (chỉ chứa khóa) đặt trong Tải về hoặc thư mục app trên ổ D: cất vào kho khóa rồi xóa tệp. */
  async nhanTepKhoa(): Promise<boolean> {
    const thu: string[] = [path.dirname(khoGoc())];
    try {
      thu.push(app.getPath("downloads"));
    } catch {
      // không có thư mục Tải về
    }
    for (const d of thu) {
      let ds: string[] = [];
      try {
        ds = fs.readdirSync(d);
      } catch {
        continue;
      }
      for (const f of ds) {
        if (!/^claude[-_ ]api[-_ ]key( \(\d+\))?\.txt$/i.test(f)) continue;
        const tep = path.join(d, f);
        const kq = await this.luuKhoa(fs.readFileSync(tep, "utf8"));
        try {
          fs.unlinkSync(tep);
        } catch {
          // để lại nếu bị khóa
        }
        ghiNhatKy(kq.ok ? `Claude: nhận khóa từ ${f}, đã xóa tệp` : `Claude: tệp ${f} có khóa hỏng (${kq.loi}), đã xóa tệp`);
        if (kq.ok) return true;
      }
    }
    return false;
  }

  conTien(): boolean {
    const t = docTienClaude();
    return t.usd < t.tran;
  }

  moTa(): string {
    const t = docTienClaude();
    return `Tháng này đã dùng ${t.usd.toFixed(2)}/${t.tran} USD tín dụng API (${t.lan} lần gọi)`;
  }

  private congTien(moHinh: string, u: { input_tokens?: number; output_tokens?: number; cache_creation_input_tokens?: number; cache_read_input_tokens?: number }): number {
    const vao = (u.input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0);
    const g = moHinh === "claude-haiku-5-5" && vao > 100_000 ? GIA_HAIKU_DAI : GIA[moHinh] ?? GIA["claude-opus-5-5"];
    const usd =
      ((u.input_tokens ?? 0) * g[0] + (u.output_tokens ?? 0) * g[1] + (u.cache_creation_input_tokens ?? 0) * g[2] + (u.cache_read_input_tokens ?? 0) * g[3]) / 1e6;
    const t = docTienClaude();
    t.usd = Math.round((t.usd + usd) * 1e5) / 1e5;
    t.lan += 1;
    ghiJson(tepTien(), t);
    return usd;
  }

  /** Một lần gọi Claude; tự thử lại khi quá tải (429, 5xx). Chạm trần tháng thì báo lỗi, không gọi. */
  async goi(o: { moHinh?: string; heThong?: string; noiDung: KhoiNoiDung[]; toiDa?: number; congCu?: CongCu }): Promise<{ chu: string; usd: number; dungVi?: string; vao?: unknown }> {
    const khoa = await this.khoa();
    if (!khoa) throw new Error("Chưa có khóa Claude API (thẻ Trạm AI → Trợ lý Claude)");
    if (!this.conTien()) throw new Error(`Đã chạm trần ${docTienClaude().tran} USD tháng này`);
    const moHinh = MO_HINH[o.moHinh ?? "vua"] ?? o.moHinh ?? MO_HINH.vua;
    let boKhuon = false;
    const taoThan = () => JSON.stringify({
      model: moHinh,
      max_tokens: o.toiDa ?? 4000,
      ...(o.heThong ? { system: o.heThong } : {}),
      messages: [{ role: "user", content: o.noiDung }],
      // kết quả có cấu trúc (0.10.13): output_config.format json_schema, API bảo đảm trả JSON đúng khuôn
      // (0.10.12 dùng tool_choice bắt buộc nhưng Sonnet 5.5 không nhận kiểu "tool")
      ...(o.congCu && !boKhuon ? { output_config: { format: { type: "json_schema", schema: o.congCu.khuon } } } : {}),
    });
    for (let lan = 0; ; lan++) {
      const r = await net.fetch(`${API}/messages`, {
        method: "POST",
        headers: { "x-api-key": khoa, "anthropic-version": PHIEN_BAN_API, "content-type": "application/json" },
        body: taoThan(),
      });
      const chu = await r.text();
      if (r.ok) {
        const j = JSON.parse(chu) as { content?: { type: string; text?: string; name?: string; input?: unknown }[]; usage?: Record<string, number>; stop_reason?: string };
        const usd = this.congTien(moHinh, j.usage ?? {});
        this.loiGanNhat = undefined;
        const chuRa = (j.content ?? []).filter((b) => b.type === "text").map((b) => b.text ?? "").join("");
        let vao: unknown;
        if (o.congCu && !boKhuon && j.stop_reason === "end_turn") {
          try {
            vao = JSON.parse(chuRa);
          } catch {
            vao = undefined;
          }
        }
        return { chu: chuRa, usd, dungVi: j.stop_reason, vao };
      }
      if ((r.status === 429 || r.status >= 500) && lan < 4) {
        const doi = Number(r.headers.get("retry-after")) || 2 ** lan * 5;
        await ngu(Math.min(120, doi) * 1000);
        continue;
      }
      let thongBao = chu.slice(0, 300);
      try {
        thongBao = (JSON.parse(chu) as { error?: { message?: string } }).error?.message ?? thongBao;
      } catch {
        // giữ nguyên chữ
      }
      // API không nhận khuôn (mô hình, khuôn quá phức tạp): gọi lại một lần không khuôn, đọc JSON như cũ
      if (r.status === 400 && o.congCu && !boKhuon && /output_config|json_schema|schema/i.test(thongBao)) {
        boKhuon = true;
        continue;
      }
      if (/credit balance is too low/i.test(thongBao)) thongBao = "Hết tín dụng API tháng này (Console báo credit balance too low)";
      this.loiGanNhat = `${r.status}: ${thongBao}`;
      throw new Error(`Claude API ${r.status}: ${thongBao}`);
    }
  }

  // ---------- Hình đưa cho Claude xem ----------

  /** Video: 6 khung trải đều cả đoạn (3 x 2, mỗi khung rộng 512), để thấy cả đồ sai lọt vào cuối đoạn. */
  async tamGhepSoat(video: string, ra: string): Promise<{ tep: string; moc: number[] }> {
    const d = await doVideo(video);
    const giay = Math.max(0.5, d.giay || 8);
    const moc = [1, 3, 5, 7, 9, 11].map((k) => Math.max(0, Math.min(giay - 0.05, (k / 12) * giay)));
    const args: string[] = ["-y"];
    for (const t of moc) args.push("-ss", t.toFixed(2), "-i", video);
    const loc = moc.map((_, i) => `[${i}:v]scale=512:288:force_original_aspect_ratio=decrease,pad=512:288:(ow-iw)/2:(oh-ih)/2,setsar=1[k${i}]`).join(";");
    args.push("-filter_complex", `${loc};[k0][k1][k2]hstack=3[t];[k3][k4][k5]hstack=3[u];[t][u]vstack=2[o]`, "-map", "[o]", "-frames:v", "1", "-q:v", "3", ra);
    const r = await chayFfmpeg(args, 180);
    if (r.ma !== 0 || !fs.existsSync(ra)) throw new Error(`không trích được khung: ${r.loi.slice(-200)}`);
    return { tep: ra, moc };
  }

  /** Ảnh lớn thu về cạnh dài 1568 (cỡ Claude xem tốt nhất) rồi đọc base64. */
  async khoiAnh(tep: string): Promise<KhoiNoiDung> {
    const duoi = path.extname(tep).toLowerCase();
    let doc = tep;
    let kieu = DUOI_ANH[duoi] ?? "image/jpeg";
    if (fs.statSync(tep).size > 3_500_000 || !DUOI_ANH[duoi]) {
      doc = path.join(thuMucViec(), "tam", `${Date.now()}-${tenAnToan(path.basename(tep))}.jpg`);
      const r = await chayFfmpeg(["-y", "-i", tep, "-vf", "scale='if(gt(iw,ih),min(1568,iw),-2)':'if(gt(iw,ih),-2,min(1568,ih))'", "-frames:v", "1", "-q:v", "3", doc], 60);
      if (r.ma !== 0) throw new Error(`không đọc được ảnh ${path.basename(tep)}`);
      kieu = "image/jpeg";
    }
    return { type: "image", source: { type: "base64", media_type: kieu, data: fs.readFileSync(doc).toString("base64") } };
  }

  // ---------- Soát cảnh AI ----------

  async soat(o: {
    tep: string;
    phim?: string;
    boiCanh?: string;
    loiDoc?: string;
    cauLenh?: string;
    canCo?: string[];
    cam?: string[];
    moHinh?: string;
  }): Promise<SoatClaude & { usd: number; tamGhep?: string }> {
    const laVideo = DUOI_VIDEO.includes(path.extname(o.tep).toLowerCase());
    let anh: KhoiNoiDung;
    let moTaKhung = "Ảnh dưới đây là một khung hình.";
    let tg: string | undefined;
    if (laVideo) {
      const g = await this.tamGhepSoat(o.tep, path.join(thuMucViec(), "tam", `${Date.now()}-${tenAnToan(path.basename(o.tep))}_6khung.jpg`));
      tg = g.tep;
      anh = await this.khoiAnh(g.tep);
      moTaKhung = `Ảnh dưới đây ghép 6 khung của một video, đọc trái sang phải, hàng trên rồi hàng dưới, lần lượt ở giây ${g.moc.map((t) => t.toFixed(1)).join(", ")}.`;
    } else {
      anh = await this.khoiAnh(o.tep);
    }
    const heThong =
      "Bạn là người soát lịch sử cho phim tài liệu lịch sử của Nguyen Toan Studio. Cảnh AI phải đúng nơi, đúng thời. " +
      "Soát đúng các mục: (1) kien_truc: kiến trúc, địa hình, cây cối đúng nơi đúng thời (ví dụ người Inca không xây vòm cuốn; Việt Nam thế kỷ 10 không có mái ngói vàng kiểu cung điện Bắc Kinh, không tháp, lỗ châu mai kiểu châu Âu); " +
      "(2) trang_phuc: trang phục, đầu tóc, mũ, vũ khí, giáp, thuyền, con vật đúng dân tộc và thời đại; " +
      "(3) vat_chinh: người và vật chính mà cảnh phải có đều có mặt, vật cầm trên tay khớp lời đọc; " +
      "(4) do_hien_dai: không lọt đồ hiện đại, chữ, logo, biển hiệu, người mặc đồ hiện đại, khán giả kiểu lễ hội, tái hiện; " +
      "(5) meo_mo: người, ngựa, tay chân không méo, không dị dạng, không ai nhìn thẳng máy quay; " +
      "(6) khop_loi_doc: hình khớp lời đọc của cảnh. " +
      "Bỏ qua chữ \"Veo\" nhỏ mờ ở góc dưới bên phải và dấu sao Gemini mờ: đó là dấu bắt buộc của công cụ, được giữ. " +
      "Chỉ kết luận theo những gì thấy trong khung; chỗ không chắc thì nói không chắc, không đoán. " +
      'Trả lời DUY NHẤT một khối JSON: {"dat": bool, "muc": {"kien_truc": {"dat": bool, "ghi_chu": "..."}, "trang_phuc": {...}, "vat_chinh": {...}, "do_hien_dai": {...}, "meo_mo": {...}, "khop_loi_doc": {...}}, ' +
      '"khung_loi": [số thứ tự khung có lỗi, từ 1], "dung_duoc_den_giay": giây cuối còn dùng được hoặc -1 nếu dùng được hết, "tom_tat": "một câu tiếng Việt"}. ' +
      "Trong chuỗi không dùng dấu ngoặc kép thẳng (dùng « » hoặc ngoặc đơn). " +
      "dat = true chỉ khi mọi mục đạt. Ghi chú viết tiếng Việt, ngắn.";
    const chu = [
      moTaKhung,
      o.phim ? `Phim: ${o.phim}.` : "",
      o.boiCanh ? `Bối cảnh lịch sử đã kiểm: ${o.boiCanh}` : "",
      o.loiDoc ? `Lời đọc của cảnh: ${o.loiDoc}` : "",
      o.cauLenh ? `Câu lệnh đã dùng để tạo cảnh: ${o.cauLenh}` : "",
      o.canCo?.length ? `Cảnh phải có: ${o.canCo.join("; ")}.` : "",
      o.cam?.length ? `Cấm có: ${o.cam.join("; ")}.` : "",
    ].filter(Boolean).join("\n");
    const kq = await this.goi({ moHinh: o.moHinh ?? "vua", heThong, noiDung: [anh, { type: "text", text: chu }], toiDa: 2000, congCu: CONG_CU_SOAT });
    type KqSoat = { dat: boolean; muc?: SoatClaude["muc"]; khung_loi?: number[]; dung_duoc_den_giay?: number | null; tom_tat?: string };
    const j = (kq.vao as KqSoat | undefined) ?? tachJson<KqSoat>(kq.chu);
    return {
      dat: !!j.dat,
      muc: j.muc ?? {},
      khungLoi: j.khung_loi ?? [],
      dungDuocDenGiay: typeof j.dung_duoc_den_giay === "number" && j.dung_duoc_den_giay >= 0 ? j.dung_duoc_den_giay : null,
      tomTat: j.tom_tat ?? "",
      luc: bayGio(),
      moHinh: MO_HINH[o.moHinh ?? "vua"] ?? MO_HINH.vua,
      usd: kq.usd,
      tamGhep: tg,
    };
  }

  /** Tự soát video mới của cảnh AI trong kho (tối đa vài cảnh mỗi lượt, chỉ video nhận trong 7 ngày). */
  async tuSoatKho(baoDoi: () => void, toiDa = 3): Promise<number> {
    let n = 0;
    const moc = Date.now() - 7 * 86400e3;
    for (const c of dsCanh()) {
      if (n >= toiDa || !this.conTien()) break;
      for (const kq of c.ketQua) {
        if (n >= toiDa) break;
        const k2 = kq as KetQua & { soatLoi?: string; soatLan?: number };
        const loiDocJson = !!k2.soatLoi && /JSON|Expected|Unexpected/i.test(k2.soatLoi);
        if (kq.soat || (k2.soatLoi && !loiDocJson) || (k2.soatLan ?? 0) >= 2 || Date.parse(kq.luc) < moc || !fs.existsSync(kq.tep)) continue;
        n += 1;
        try {
          const s = await this.soat({ tep: kq.tep, phim: c.phim, boiCanh: c.moTa, cauLenh: c.prompt, cam: c.neg ? [c.neg] : undefined });
          const { usd: _u, tamGhep: tg, ...gon } = s;
          kq.soat = gon;
          if (tg) kq.tamGhep6 = tg;
          luuCanh(c, `Claude soát ${path.basename(kq.tep)}: ${s.dat ? "ĐẠT" : "SAI"} — ${s.tomTat}`);
        } catch (e) {
          k2.soatLoi = (e as Error).message.slice(0, 200);
          k2.soatLan = (k2.soatLan ?? 0) + 1;
          luuCanh(c as CanhAi, `Claude soát lỗi: ${(e as Error).message.slice(0, 200)}`);
          if (/trần|tín dụng|401|khóa/i.test((e as Error).message)) break;
        }
        baoDoi();
      }
    }
    return n;
  }

  // ---------- Việc trong thư mục viec ----------

  async lamViec(ten: string, v: Record<string, unknown>): Promise<Record<string, unknown>> {
    const xong = path.join(thuMucViec(), "xong");
    const s = (k: string) => (typeof v[k] === "string" ? (v[k] as string) : undefined);
    const ds = (k: string) => (Array.isArray(v[k]) ? (v[k] as unknown[]).map(String) : undefined);
    switch (v.loai) {
      case "soat-canh": {
        const teps = ds("tep_list") ?? (s("tep") ? [s("tep")!] : []);
        if (!teps.length) throw new Error("soat-canh cần tep hoặc tep_list");
        const kq = [];
        for (const t of teps) {
          const r = await this.soat({ tep: t, phim: s("phim"), boiCanh: s("boi_canh"), loiDoc: s("loi_doc"), cauLenh: s("cau_lenh"), canCo: ds("can_co"), cam: ds("cam"), moHinh: s("mo_hinh") });
          kq.push({ tep: t, ...r });
        }
        return { ket_qua: kq, dat_het: kq.every((x) => x.dat) };
      }
      case "dich":
        return this.dich(ten, v, xong);
      case "cau-lenh":
        return this.cauLenh(ten, v, xong);
      case "tu-do":
        return this.tuDo(ten, v, xong);
      default:
        throw new Error(`loại việc lạ: ${String(v.loai)} (có: soat-canh, dich, cau-lenh, tu-do)`);
    }
  }

  private async dich(ten: string, v: Record<string, unknown>, xong: string): Promise<Record<string, unknown>> {
    const tep = String(v.tep ?? "");
    const sang = String(v.sang ?? "en");
    const tenNgu = sang === "en" ? "tiếng Anh" : sang === "vi" ? "tiếng Việt" : sang;
    const ghiChu = typeof v.ghi_chu === "string" ? v.ghi_chu : "";
    const goc = fs.readFileSync(tep, "utf8").replace(/^\uFEFF/, "");
    const heThong =
      `Bạn dịch lời phim tài liệu lịch sử sang ${tenNgu} cho kênh YouTube. Giọng bình thản, trang trọng, câu tự nhiên như người bản ngữ viết; ` +
      "giữ đúng tên người, địa danh, năm, số liệu; tên Việt viết không dấu nếu dịch sang tiếng Anh (Ngô Quyền → Ngo Quyen). Không thêm, không bớt ý. " +
      (ghiChu ? `Lưu ý riêng: ${ghiChu}` : "");
    if (tep.toLowerCase().endsWith(".srt")) {
      const khoi = goc.split(/\r?\n\r?\n+/).map((b) => b.split(/\r?\n/)).filter((b) => b.length >= 3 && /-->/.test(b[1]));
      const chu = khoi.map((b) => b.slice(2).join("\n"));
      const ra: string[] = [];
      for (let i = 0; i < chu.length; i += 120) {
        const phan = chu.slice(i, i + 120);
        const kq = await this.goi({
          moHinh: String(v.mo_hinh ?? "vua"),
          heThong: heThong + ' Nhận mảng JSON các dòng phụ đề theo thứ tự; trả DUY NHẤT mảng JSON cùng số phần tử, mỗi phần tử là bản dịch của dòng tương ứng (giữ xuống dòng \\n nếu có).',
          noiDung: [{ type: "text", text: JSON.stringify(phan) }],
          toiDa: 8000,
        });
        const dich = tachJson<string[]>(kq.chu);
        if (dich.length !== phan.length) throw new Error(`đoạn ${i / 120 + 1}: trả ${dich.length} dòng, cần ${phan.length}`);
        ra.push(...dich);
      }
      const srt = khoi.map((b, i) => `${i + 1}\n${b[1]}\n${ra[i]}`).join("\n\n") + "\n";
      const tepRa = path.join(xong, `${ten}.${sang}.srt`);
      fs.writeFileSync(tepRa, srt, "utf8");
      if (typeof v.ra === "string") fs.writeFileSync(v.ra, srt, "utf8");
      return { tep_ra: tepRa, so_dong: khoi.length };
    }
    // chữ thường: chia theo đoạn, mỗi phần khoảng 8.000 ký tự
    const doan = goc.split(/\n\s*\n/);
    const phan: string[] = [];
    let cur = "";
    for (const d of doan) {
      if (cur && cur.length + d.length > 8000) {
        phan.push(cur);
        cur = "";
      }
      cur += (cur ? "\n\n" : "") + d;
    }
    if (cur) phan.push(cur);
    const ra: string[] = [];
    for (const p of phan) {
      const kq = await this.goi({ moHinh: String(v.mo_hinh ?? "vua"), heThong: heThong + " Giữ nguyên cách chia đoạn, dấu đầu dòng, mã định dạng. Chỉ trả bản dịch.", noiDung: [{ type: "text", text: p }], toiDa: 12000 });
      ra.push(kq.chu.trim());
    }
    const tepRa = path.join(xong, `${ten}.${sang}${path.extname(tep) || ".txt"}`);
    fs.writeFileSync(tepRa, ra.join("\n\n") + "\n", "utf8");
    if (typeof v.ra === "string") fs.writeFileSync(v.ra, ra.join("\n\n") + "\n", "utf8");
    return { tep_ra: tepRa, so_phan: phan.length };
  }

  private async cauLenh(ten: string, v: Record<string, unknown>, xong: string): Promise<Record<string, unknown>> {
    const canh = Array.isArray(v.canh) ? (v.canh as Record<string, unknown>[]) : [];
    if (!canh.length) throw new Error("cau-lenh cần mảng canh");
    const heThong =
      "Bạn viết câu lệnh tiếng Anh tạo cảnh video AI (Google Flow Veo 3.1, Adobe Firefly; ảnh khung đầu Nano Banana) cho phim tài liệu lịch sử. " +
      "TRƯỚC khi viết, soát lịch sử từng cảnh từ bối cảnh đã kiểm được cung cấp, không dựa vào trí nhớ mơ hồ: (1) kiến trúc, địa hình đúng nơi đúng thời; " +
      "(2) trang phục, đầu tóc, vũ khí, ngựa, thuyền của từng bên; (3) người và vật chính phải có; (4) danh sách cấm ghi thẳng vào câu lệnh (arches, towers, battlements, " +
      "spectators on walls, modern hats or clothing, festival, reenactment, text, logos... những thứ hay lọt vào sai thời). " +
      "Ưu tiên cảnh rộng, đám đông, phong cảnh, hành động; tránh cận mặt người nói, chữ trên hình, tay thao tác phức tạp, người thật nổi tiếng. " +
      "Mỗi cảnh dùng cùng đoạn phong cách chung để liền mạch. Chỗ bối cảnh không đủ để chắc thì ghi vào can_kiem, không bịa. " +
      'Trả DUY NHẤT JSON: {"canh": [{"so": "...", "soat": {"kien_truc": "...", "trang_phuc": "...", "vat_chinh": "...", "can_kiem": "..."}, "anh_khung": "English prompt for the first-frame image", ' +
      '"chuyen_dong": "English motion prompt (camera, action, 8 seconds)", "cam": "English negative list"}]}. Phần soat viết tiếng Việt.';
    const chu = [
      v.phim ? `Phim: ${String(v.phim)}` : "",
      v.boi_canh ? `Bối cảnh lịch sử đã kiểm (nguồn có tên): ${String(v.boi_canh)}` : "",
      v.phong_cach ? `Đoạn phong cách chung: ${String(v.phong_cach)}` : "",
      v.cam_chung ? `Cấm chung: ${String(v.cam_chung)}` : "",
      `Các cảnh: ${JSON.stringify(canh)}`,
    ].filter(Boolean).join("\n");
    const kq = await this.goi({ moHinh: String(v.mo_hinh ?? "vua"), heThong, noiDung: [{ type: "text", text: chu }], toiDa: 12000, congCu: CONG_CU_CAU_LENH });
    const j = (kq.vao as { canh: Record<string, unknown>[] } | undefined) ?? tachJson<{ canh: Record<string, unknown>[] }>(kq.chu);
    const md = (j.canh ?? [])
      .map((c) => `## Cảnh ${String(c.so)}\n- Soát: ${JSON.stringify(c.soat)}\n- Ảnh khung: ${String(c.anh_khung)}\n- Chuyển động: ${String(c.chuyen_dong)}\n- Cấm: ${String(c.cam)}\n`)
      .join("\n");
    fs.writeFileSync(path.join(xong, `${ten}.md`), md, "utf8");
    return { canh: j.canh ?? [], tep_md: path.join(xong, `${ten}.md`) };
  }

  private async tuDo(ten: string, v: Record<string, unknown>, xong: string): Promise<Record<string, unknown>> {
    const noiDung: KhoiNoiDung[] = [];
    for (const t of Array.isArray(v.tep_kem) ? (v.tep_kem as unknown[]).map(String) : []) {
      const duoi = path.extname(t).toLowerCase();
      if (DUOI_ANH[duoi] || duoi === ".bmp") noiDung.push(await this.khoiAnh(t));
      else if (DUOI_VIDEO.includes(duoi)) {
        const g = await this.tamGhepSoat(t, path.join(thuMucViec(), "tam", `${Date.now()}-${tenAnToan(path.basename(t))}_6khung.jpg`));
        noiDung.push({ type: "text", text: `Tệp ${path.basename(t)}: 6 khung ở giây ${g.moc.map((x) => x.toFixed(1)).join(", ")}` }, await this.khoiAnh(g.tep));
      } else if (DUOI_CHU.includes(duoi) || !duoi) {
        const chu = fs.readFileSync(t, "utf8");
        if (chu.length > 400_000) throw new Error(`tệp ${path.basename(t)} quá dài (${chu.length} ký tự)`);
        noiDung.push({ type: "text", text: `<tep ten="${path.basename(t)}">\n${chu}\n</tep>` });
      } else throw new Error(`không đọc được loại tệp ${duoi}`);
    }
    noiDung.push({ type: "text", text: String(v.yeu_cau ?? "") });
    const kq = await this.goi({
      moHinh: String(v.mo_hinh ?? "nhanh"),
      heThong: typeof v.he_thong === "string" ? v.he_thong : "Bạn là trợ lý của xưởng phim tài liệu lịch sử Nguyen Toan Studio. Viết tiếng Việt, gọn, đúng yêu cầu, không bịa chi tiết; thiếu dữ kiện thì nói thiếu.",
      noiDung,
      toiDa: Number(v.toi_da ?? 8000),
    });
    const duoiRa = typeof v.duoi_ra === "string" ? v.duoi_ra : ".md";
    const tepRa = path.join(xong, `${ten}${duoiRa}`);
    fs.writeFileSync(tepRa, kq.chu, "utf8");
    if (typeof v.ra === "string") fs.writeFileSync(v.ra, kq.chu, "utf8");
    return { tep_ra: tepRa, het_cho: kq.dungVi === "max_tokens" };
  }
}
