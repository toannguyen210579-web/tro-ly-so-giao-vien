// Trạm giọng của NTS Dựng Phim (20/12/2026): app tự đọc lời phim trên Kaggle CPU (không tốn giờ GPU) bằng tài khoản
// Kaggle đã nối ở trạm Kaggle. Tiếng Việt: VieNeu (Thiện Minh, Ngọc Linh); tiếng Anh: Kokoro (am_michael, af_heart).
// Xưởng thả việc {"loai": "giong", ...} vào thư mục viec\; app đẩy sổ "nts-tram-giong", hỏi trạng thái 3 phút một lần,
// xong thì tải giọng đầy đủ, mốc cảnh, mốc câu về viec\xong\<tên>\ (và chép sang thư mục "ra" nếu việc có ghi).
// Mã riêng của Nguyen Toan Studio.
import { net } from "electron";
import fs from "node:fs";
import path from "node:path";
import DOC_GIONG_PY from "./py/doc_giong.py";
import { bayGio, docJson, ghiJson, ghiNhatKy } from "./kho";
import type { TramKaggle } from "./tram-kaggle";
import { thuMucViec } from "./tram-claude";

const SLUG = "nts-tram-giong";
const API = "https://api.kaggle.com/v1";

interface DangDoc {
  ten: string;
  viec: Record<string, unknown>;
  gui: string;
  phienBan?: number;
  trangThai?: string;
  lanHoi?: string;
}

async function goi<T>(dich: string, than: unknown, auth: string): Promise<T> {
  const r = await net.fetch(`${API}/${dich}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "User-Agent": "nts-dung-phim", Authorization: auth },
    body: JSON.stringify(than ?? {}),
  });
  const chu = await r.text();
  let j: Record<string, unknown> = {};
  try {
    j = JSON.parse(chu);
  } catch {
    // không phải JSON
  }
  if (!r.ok || (typeof j.code === "number" && j.code >= 400)) throw new Error(`Kaggle ${dich}: ${r.status} ${String(j.message ?? chu).slice(0, 300)}`);
  return j as T;
}

const tepDang = () => path.join(thuMucViec(), "dang", "giong.json");

export class TramGiong {
  loiGanNhat?: string;
  private lanHoi = 0;
  constructor(private kaggle: TramKaggle) {}

  dang(): DangDoc | null {
    return docJson<DangDoc>(tepDang());
  }

  moTa(): string {
    const d = this.dang();
    if (!d) return "Rảnh: thả việc giọng vào thư mục viec";
    return `Đang đọc ${String(d.viec.phim ?? d.ten)} (${String(d.viec.ngon_ngu ?? "vi")}, ${(d.viec.cau as unknown[] | undefined)?.length ?? 0} câu): ${d.trangThai ?? "QUEUED"}`;
  }

  /** Kiểm việc giọng: phải có mảng cau, mỗi câu có id và goc hoặc text. */
  static kiem(v: Record<string, unknown>): string | null {
    const cau = v.cau as Record<string, unknown>[] | undefined;
    if (!Array.isArray(cau) || !cau.length) return "việc giọng cần mảng cau";
    for (const c of cau) if (!c.id || !(c.goc || c.text)) return "mỗi câu cần id và goc (hoặc text)";
    const nn = String(v.ngon_ngu ?? "vi");
    if (nn !== "vi" && nn !== "en") return "ngon_ngu chỉ nhận vi hoặc en";
    return null;
  }

  async gui(ten: string, v: Record<string, unknown>): Promise<void> {
    const auth = await this.kaggle.xacThuc();
    const nguoi = await this.kaggle.nguoiDung();
    const nn = String(v.ngon_ngu ?? "vi");
    const cai =
      nn === "vi"
        ? "!pip install -q vieneu soundfile\n"
        : "!apt-get -qq install -y espeak-ng > /dev/null 2>&1 || true\n!pip install -q soundfile\n!pip install -q --ignore-requires-python kokoro 'misaki[en]' || true\n";
    const ma =
      "import os\n" +
      "os.makedirs('/kaggle/working', exist_ok=True)\n" +
      `open('/kaggle/working/viec_giong.json', 'w', encoding='utf-8').write(${JSON.stringify(JSON.stringify(v))})\n` +
      `open('/kaggle/working/doc_giong.py', 'w', encoding='utf-8').write(${JSON.stringify(DOC_GIONG_PY)})\n` +
      cai +
      "!cd /kaggle/working && python doc_giong.py\n";
    const so = {
      metadata: { kernelspec: { display_name: "Python 3", language: "python", name: "python3" }, language_info: { name: "python" } },
      nbformat: 4,
      nbformat_minor: 4,
      cells: [{ cell_type: "code", execution_count: null, metadata: {}, outputs: [], source: ma }],
    };
    const r = await goi<{ versionNumber?: number; error?: string }>(
      "kernels.KernelsApiService/SaveKernel",
      { slug: `${nguoi}/${SLUG}`, newTitle: SLUG, text: JSON.stringify(so), language: "python", kernelType: "notebook", isPrivate: true, enableGpu: false, enableInternet: true },
      auth,
    );
    if (r.error) throw new Error(`Kaggle không nhận sổ giọng: ${r.error}`);
    ghiJson(tepDang(), { ten, viec: v, gui: bayGio(), phienBan: r.versionNumber, trangThai: "QUEUED" } satisfies DangDoc);
    ghiNhatKy(`Giọng: gửi ${ten} lên Kaggle CPU (${nn}, ${(v.cau as unknown[]).length} câu, phiên bản ${r.versionNumber ?? "?"})`);
  }

  /** Hỏi trạng thái 3 phút một lần; xong thì tải kết quả. Trả true khi việc vừa kết thúc. */
  async hoi(): Promise<boolean> {
    const d = this.dang();
    if (!d || Date.now() - this.lanHoi < 3 * 60e3) return false;
    this.lanHoi = Date.now();
    const auth = await this.kaggle.xacThuc();
    const nguoi = await this.kaggle.nguoiDung();
    const s = await goi<{ status?: string; failureMessage?: string }>("kernels.KernelsApiService/GetKernelSessionStatus", { userName: nguoi, kernelSlug: SLUG }, auth);
    const st = String(s.status ?? "").toUpperCase() || "QUEUED";
    d.trangThai = st;
    d.lanHoi = bayGio();
    const gio = (Date.now() - Date.parse(d.gui)) / 3600e3;
    if (!/COMPLETE|ERROR|CANCEL/.test(st)) {
      if (gio > 24) {
        this.ketThuc(d, false, `Kaggle ${st.toLowerCase()} quá 24 giờ, bỏ`);
        return true;
      }
      ghiJson(tepDang(), d);
      return false;
    }
    const dich = path.join(thuMucViec(), "xong", d.ten);
    fs.mkdirSync(dich, { recursive: true });
    let trang: string | undefined;
    const da: string[] = [];
    do {
      const o = await goi<{ files?: { url?: string; fileName?: string }[]; nextPageToken?: string }>(
        "kernels.KernelsApiService/ListKernelSessionOutput",
        { userName: nguoi, kernelSlug: SLUG, pageSize: 200, ...(trang ? { pageToken: trang } : {}) },
        auth,
      );
      for (const f of o.files ?? []) {
        const ten = f.fileName ?? "";
        if (!f.url || !/(^|\/)ket_qua\//.test(ten)) continue;
        try {
          let r = await net.fetch(f.url);
          if (r.status === 401 || r.status === 403) r = await net.fetch(f.url, { headers: { Authorization: auth } });
          if (!r.ok) throw new Error(`HTTP ${r.status}`);
          fs.writeFileSync(path.join(dich, path.basename(ten)), Buffer.from(await r.arrayBuffer()));
          da.push(path.basename(ten));
        } catch (e) {
          ghiNhatKy(`Giọng: tải ${ten} lỗi: ${(e as Error).message}`);
        }
      }
      trang = o.nextPageToken || undefined;
    } while (trang);
    // đạt khi có giọng đầy đủ và mốc cảnh không rỗng; câu hỏng (nếu có) ghi vào ghi chú
    let soCanh = 0;
    let hongCau: string[] = [];
    try {
      soCanh = (JSON.parse(fs.readFileSync(path.join(dich, "canh_thoi_gian.json"), "utf8")) as unknown[]).length;
      hongCau = (JSON.parse(fs.readFileSync(path.join(dich, "tom_tat.json"), "utf8")) as { hong?: string[] }).hong ?? [];
    } catch {
      // thiếu tệp: coi như hỏng
    }
    const ok = da.includes("giong_full.wav") && soCanh > 0;
    if (ok && typeof d.viec.ra === "string") {
      try {
        fs.mkdirSync(d.viec.ra, { recursive: true });
        for (const f of da) fs.copyFileSync(path.join(dich, f), path.join(d.viec.ra, f));
      } catch (e) {
        ghiNhatKy(`Giọng: chép sang ${d.viec.ra} lỗi: ${(e as Error).message}`);
      }
    }
    const ghiChu = ok
      ? `xong, ${soCanh} cảnh, ${da.length} tệp ở viec\\xong\\${d.ten}\\${hongCau.length ? `; ${hongCau.length} câu hỏng: ${hongCau.slice(0, 8).join(", ")}` : ""}`
      : `Kaggle ${st}${s.failureMessage ? `: ${s.failureMessage}` : ""}, không ra giọng (xem log_giong.txt ở viec\\xong\\${d.ten}\\; tệp tải được: ${da.join(", ") || "không"})`;
    this.ketThuc(d, ok, ghiChu, da);
    return true;
  }

  private ketThuc(d: DangDoc, ok: boolean, loi: string, tep: string[] = []): void {
    const g = thuMucViec();
    const tom = { viec: `${d.ten}.json`, loai: "giong", xong: bayGio(), dat: ok, ghi_chu: loi, tep, thu_muc: path.join(g, "xong", d.ten), ra: d.viec.ra ?? null };
    if (ok) ghiJson(path.join(g, "xong", `${d.ten}.ket-qua.json`), tom);
    else fs.writeFileSync(path.join(g, "loi", `${d.ten}.loi.txt`), `${bayGio()} ${loi}\n`, "utf8");
    ghiJson(path.join(g, ok ? "da-lam" : "loi", `${d.ten}-${Date.now()}.json`), d.viec);
    // bỏ bản tệp việc đã chuyển vào dang\ lúc gửi
    for (const f of fs.readdirSync(path.join(g, "dang"))) {
      if (f.startsWith(`${d.ten}-`) && f.endsWith(".json")) fs.rmSync(path.join(g, "dang", f), { force: true });
    }
    fs.rmSync(tepDang(), { force: true });
    this.loiGanNhat = ok ? undefined : loi;
    ghiNhatKy(`Giọng: ${d.ten} ${ok ? "XONG" : "HỎNG"}: ${loi}`);
  }
}
