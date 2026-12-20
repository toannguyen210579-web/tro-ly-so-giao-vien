// Trạm tô màu của NTS Dựng Phim (20/12/2026): app tự tô màu ảnh, phim đen trắng trên Kaggle CPU (không tốn giờ GPU) bằng
// tài khoản Kaggle đã nối. Mô hình Zhang và cộng sự (ECCV 2016, Caffe, BSD-2) chạy bằng OpenCV DNN (py/to_mau.py).
// Xưởng thả việc {"loai": "to-mau", "tep": [...], "ve": "D:\\..."}; tệp là đường dẫn trên máy bàn hoặc địa chỉ web (app tải
// về trước). App đưa các tệp lên một bộ dữ liệu riêng tư tạm trên Kaggle, đẩy sổ "nts-tram-to-mau", hỏi trạng thái 2 phút
// một lần, xong thì tải ảnh, phim đã tô về thư mục "ve" (mặc định viec\xong\<tên>\) rồi xóa bộ dữ liệu tạm.
// Mã riêng của Nguyen Toan Studio.
import { net } from "electron";
import fs from "node:fs";
import path from "node:path";
import TO_MAU_PY from "./py/to_mau.py";
import { bayGio, docJson, ghiJson, ghiNhatKy } from "./kho";
import type { TramKaggle } from "./tram-kaggle";
import { thuMucViec } from "./tram-claude";

const SLUG = "nts-tram-to-mau";
const API = "https://api.kaggle.com/v1";
const UA = "NTSDungPhim/0.10 (Nguyen Toan Studio; nguyentoanstudio.com)";
const DUOI = /\.(jpe?g|png|webp|bmp|tiff?|mp4|mov|m4v|mkv|avi|webm|mpe?g)$/i;
const TOI_DA_BYTE = 500 * 1024 * 1024;

interface TepLen {
  /** đường dẫn hoặc địa chỉ gốc trong việc */
  goc: string;
  /** tên tệp trên Kaggle (chữ không dấu, có số thứ tự) */
  ten: string;
  /** tên gốc (không đuôi) để đặt tên tệp ra */
  than: string;
}

interface DangTo {
  ten: string;
  viec: Record<string, unknown>;
  gui: string;
  boDuLieu: string;
  tep: TepLen[];
  phienBan?: number;
  trangThai?: string;
  lanHoi?: string;
}

const ngu = (ms: number) => new Promise((r) => setTimeout(r, ms));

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

/** Chữ không dấu, chỉ chữ số và gạch ngang (tên tệp trên Kaggle). */
export function khongDau(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .replace(/[^A-Za-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60) || "tep";
}

const tepDang = () => path.join(thuMucViec(), "dang", "to-mau.json");

export class TramToMau {
  loiGanNhat?: string;
  private lanHoi = 0;
  private thuLai = new Map<string, { lan: number; luc: number }>();
  constructor(private kaggle: TramKaggle) {}

  /** Gửi lỗi thì chờ 15 phút mới thử lại (khỏi tải tệp lên Kaggle liên tục). */
  nenGui(ten: string): boolean {
    const x = this.thuLai.get(ten);
    return !x || Date.now() - x.luc > 15 * 60e3;
  }

  /** Ghi một lần gửi lỗi, trả số lần đã lỗi. */
  ghiLoiGui(ten: string): number {
    const x = this.thuLai.get(ten) ?? { lan: 0, luc: 0 };
    x.lan += 1;
    x.luc = Date.now();
    this.thuLai.set(ten, x);
    return x.lan;
  }

  dang(): DangTo | null {
    return docJson<DangTo>(tepDang());
  }

  moTa(): string {
    const d = this.dang();
    if (!d) return "Rảnh: thả việc to-mau vào thư mục viec";
    return `Đang tô màu ${d.tep.length} tệp (${d.ten}): ${d.trangThai ?? "QUEUED"}`;
  }

  /** Kiểm việc tô màu: mảng tep gồm đường dẫn, địa chỉ web hoặc {url|duong_dan, ten}. */
  static kiem(v: Record<string, unknown>): string | null {
    const ds = v.tep;
    if (!Array.isArray(ds) || !ds.length) return "việc to-mau cần mảng tep (đường dẫn trên máy bàn hoặc địa chỉ web)";
    if (ds.length > 60) return "mỗi việc to-mau tối đa 60 tệp";
    for (const x of ds) {
      const s = typeof x === "string" ? x : String((x as Record<string, unknown>)?.url ?? (x as Record<string, unknown>)?.duong_dan ?? "");
      if (!s) return "mỗi tệp cần đường dẫn hoặc url";
    }
    if (v.ve !== undefined && (typeof v.ve !== "string" || !(/^[A-Za-z]:\\/.test(v.ve) || path.isAbsolute(v.ve)))) {
      return "\"ve\" phải là đường dẫn đầy đủ của thư mục đích";
    }
    return null;
  }

  /** Lấy tệp về máy (tệp web thì tải), trả đường dẫn trên máy và tên gốc. */
  private async layTep(ten: string, ds: unknown[]): Promise<{ duongDan: string; than: string; goc: string }[]> {
    const tam = path.join(thuMucViec(), "tam", `to-mau-${ten}`);
    const kq: { duongDan: string; than: string; goc: string }[] = [];
    for (const x of ds) {
      const o = typeof x === "string" ? { url: x } : (x as Record<string, unknown>);
      const nguon = String(o.url ?? o.duong_dan ?? "");
      let tenTep = typeof o.ten === "string" && o.ten ? o.ten : "";
      if (/^https?:\/\//i.test(nguon)) {
        if (!tenTep) tenTep = decodeURIComponent(new URL(nguon).pathname.split("/").pop() || `tep-${kq.length + 1}.jpg`);
        tenTep = tenTep.replace(/[<>:"/\\|?*]+/g, "_");
        fs.mkdirSync(tam, { recursive: true });
        const dich = path.join(tam, tenTep);
        if (!fs.existsSync(dich) || fs.statSync(dich).size === 0) {
          let loi = "";
          for (let lan = 0; lan < 3; lan++) {
            try {
              const r = await net.fetch(nguon, { headers: { "User-Agent": UA } });
              if (r.status === 429) {
                loi = "HTTP 429";
                await ngu(15_000 * (lan + 1));
                continue;
              }
              if (!r.ok) throw new Error(`HTTP ${r.status}`);
              fs.writeFileSync(dich, Buffer.from(await r.arrayBuffer()));
              loi = "";
              break;
            } catch (e) {
              loi = (e as Error).message;
              await ngu(3000);
            }
          }
          if (loi) throw new Error(`tải ${nguon} lỗi: ${loi}`);
          await ngu(1200);
        }
        kq.push({ duongDan: dich, than: path.parse(tenTep).name, goc: nguon });
      } else {
        if (!fs.existsSync(nguon)) throw new Error(`không thấy tệp ${nguon}`);
        kq.push({ duongDan: nguon, than: path.parse(tenTep || nguon).name, goc: nguon });
      }
    }
    for (const t of kq) {
      if (!DUOI.test(t.duongDan)) throw new Error(`chưa tô được loại tệp này: ${t.duongDan} (nhận ảnh jpg, png, webp, bmp, tif; phim mp4, mov, mkv, avi, webm, mpg)`);
      const n = fs.statSync(t.duongDan).size;
      if (n > TOI_DA_BYTE) throw new Error(`tệp quá lớn (${Math.round(n / 1048576)} MB, tối đa 500 MB): ${t.duongDan}`);
    }
    return kq;
  }

  /** Đưa một tệp lên Kaggle (tải lên kiểu nối tiếp của Google), trả mã tệp để gắn vào bộ dữ liệu. */
  private async dayTep(tep: string, ten: string, auth: string): Promise<string> {
    const st = fs.statSync(tep);
    const b = await goi<{ token?: string; createUrl?: string }>(
      "blobs.BlobApiService/StartBlobUpload",
      { type: "DATASET", name: ten, contentLength: st.size, lastModifiedEpochSeconds: Math.floor(st.mtimeMs / 1000) },
      auth,
    );
    if (!b.token || !b.createUrl) throw new Error(`Kaggle không cấp chỗ tải lên cho ${ten}`);
    const du = fs.readFileSync(tep);
    let loi = "";
    for (let lan = 0; lan < 4; lan++) {
      try {
        const r = await net.fetch(b.createUrl, { method: "PUT", body: du });
        if (r.status === 200 || r.status === 201) return b.token;
        loi = `HTTP ${r.status}`;
      } catch (e) {
        loi = (e as Error).message;
      }
      await ngu(5000 * (lan + 1));
    }
    throw new Error(`tải ${ten} lên Kaggle lỗi: ${loi}`);
  }

  async gui(ten: string, v: Record<string, unknown>): Promise<void> {
    const auth = await this.kaggle.xacThuc();
    const nguoi = await this.kaggle.nguoiDung();
    const ds = await this.layTep(ten, v.tep as unknown[]);
    // tên tệp trên Kaggle: số thứ tự + chữ không dấu (khỏi trùng, khỏi lỗi dấu)
    const tep: TepLen[] = ds.map((x, i) => ({
      goc: x.goc,
      than: x.than,
      ten: `f${String(i + 1).padStart(2, "0")}-${khongDau(x.than)}${path.extname(x.duongDan).toLowerCase()}`,
    }));
    const tokens: { token: string }[] = [];
    for (let i = 0; i < ds.length; i++) tokens.push({ token: await this.dayTep(ds[i].duongDan, tep[i].ten, auth) });
    const boDuLieu = `nts-to-mau-${Date.now().toString(36)}`;
    const taoBo = async (giayPhep: string) =>
      goi<{ ref?: string; status?: string; error?: string }>(
        "datasets.DatasetApiService/CreateDataset",
        { ownerSlug: nguoi, slug: boDuLieu, title: `NTS to mau ${boDuLieu.slice(-8)}`, licenseName: giayPhep, isPrivate: true, files: tokens,
          description: "Tep tam cua app NTS Dung Phim de to mau; app tu xoa sau khi xong." },
        auth,
      );
    // giấy phép "unknown" (ảnh tư liệu của người khác); Kaggle không nhận thì dùng CC0 cho bộ dữ liệu riêng tư tạm này
    let tao: { ref?: string; status?: string; error?: string };
    try {
      tao = await taoBo("unknown");
    } catch (e) {
      if (!/licen/i.test((e as Error).message)) throw e;
      tao = { error: (e as Error).message };
    }
    if (tao.error && /licen/i.test(tao.error)) tao = await taoBo("CC0-1.0");
    if (tao.error) throw new Error(`Kaggle không tạo được bộ dữ liệu tạm: ${tao.error}`);
    // chờ bộ dữ liệu sẵn sàng (thường dưới một phút)
    let st = "";
    for (let lan = 0; lan < 40; lan++) {
      await ngu(10_000);
      const s = await goi<{ status?: string }>("datasets.DatasetApiService/GetDatasetStatus", { ownerSlug: nguoi, datasetSlug: boDuLieu }, auth).catch(() => ({ status: "" }));
      st = String(s.status ?? "").toUpperCase();
      if (st === "READY" || st === "FAILED") break;
    }
    if (st !== "READY") {
      await this.xoaBo(boDuLieu);
      throw new Error(`bộ dữ liệu tạm trên Kaggle chưa sẵn sàng (${st || "không rõ"})`);
    }
    const viecPy = { tep: tep.map((t) => ({ ten: t.ten })), bao_hoa: Number(v.bao_hoa ?? 1.25), muot: Number(v.muot ?? 0.6) };
    const ma =
      "import os\n" +
      "os.makedirs('/kaggle/working', exist_ok=True)\n" +
      `open('/kaggle/working/viec_to_mau.json', 'w', encoding='utf-8').write(${JSON.stringify(JSON.stringify(viecPy))})\n` +
      `open('/kaggle/working/to_mau.py', 'w', encoding='utf-8').write(${JSON.stringify(TO_MAU_PY)})\n` +
      // OpenCV 5 bỏ hàm đọc mô hình Caffe: máy Kaggle có OpenCV 5 thì cài riêng OpenCV 4 vào /tmp/cv4
      "!python -c \"import cv2,sys; sys.exit(0 if hasattr(cv2.dnn,'readNetFromCaffe') else 1)\" || pip install -q --target /tmp/cv4 'opencv-python-headless>=4.8,<5'\n" +
      "!cd /kaggle/working && python to_mau.py\n";
    const so = {
      metadata: { kernelspec: { display_name: "Python 3", language: "python", name: "python3" }, language_info: { name: "python" } },
      nbformat: 4,
      nbformat_minor: 4,
      cells: [{ cell_type: "code", execution_count: null, metadata: {}, outputs: [], source: ma }],
    };
    let r: { versionNumber?: number; error?: string };
    try {
      r = await goi<{ versionNumber?: number; error?: string }>(
        "kernels.KernelsApiService/SaveKernel",
        { slug: `${nguoi}/${SLUG}`, newTitle: SLUG, text: JSON.stringify(so), language: "python", kernelType: "notebook", isPrivate: true,
          enableGpu: false, enableInternet: true, datasetDataSources: [`${nguoi}/${boDuLieu}`] },
        auth,
      );
      if (r.error) throw new Error(`Kaggle không nhận sổ tô màu: ${r.error}`);
    } catch (e) {
      await this.xoaBo(boDuLieu);
      throw e;
    }
    ghiJson(tepDang(), { ten, viec: v, gui: bayGio(), boDuLieu, tep, phienBan: r.versionNumber, trangThai: "QUEUED" } satisfies DangTo);
    ghiNhatKy(`Tô màu: gửi ${ten} lên Kaggle CPU (${tep.length} tệp, bộ dữ liệu ${boDuLieu}, phiên bản ${r.versionNumber ?? "?"})`);
  }

  private async xoaBo(bo: string): Promise<void> {
    try {
      const auth = await this.kaggle.xacThuc();
      const nguoi = await this.kaggle.nguoiDung();
      await goi("datasets.DatasetApiService/DeleteDataset", { ownerSlug: nguoi, datasetSlug: bo }, auth);
    } catch (e) {
      ghiNhatKy(`Tô màu: xóa bộ dữ liệu tạm ${bo} lỗi (không ảnh hưởng kết quả): ${(e as Error).message}`);
    }
  }

  /** Hỏi trạng thái 2 phút một lần; xong thì tải kết quả. Trả true khi việc vừa kết thúc. */
  async hoi(): Promise<boolean> {
    const d = this.dang();
    if (!d || Date.now() - this.lanHoi < 2 * 60e3) return false;
    this.lanHoi = Date.now();
    const auth = await this.kaggle.xacThuc();
    const nguoi = await this.kaggle.nguoiDung();
    const s = await goi<{ status?: string; failureMessage?: string }>("kernels.KernelsApiService/GetKernelSessionStatus", { userName: nguoi, kernelSlug: SLUG }, auth);
    const st = String(s.status ?? "").toUpperCase() || "QUEUED";
    d.trangThai = st;
    d.lanHoi = bayGio();
    if (!/COMPLETE|ERROR|CANCEL/.test(st)) {
      if ((Date.now() - Date.parse(d.gui)) / 3600e3 > 12) {
        await this.ketThuc(d, false, `Kaggle ${st.toLowerCase()} quá 12 giờ, bỏ`);
        return true;
      }
      ghiJson(tepDang(), d);
      return false;
    }
    const g = thuMucViec();
    const veDich = typeof d.viec.ve === "string" && d.viec.ve ? d.viec.ve : path.join(g, "xong", d.ten);
    fs.mkdirSync(veDich, { recursive: true });
    const nhatKy = path.join(g, "xong", `${d.ten}-nhat-ky`);
    const tai: string[] = [];
    let tomTat: { tep?: { ten: string; ra?: string; dat?: boolean; loi?: string }[] } = {};
    let trang: string | undefined;
    do {
      const o = await goi<{ files?: { url?: string; fileName?: string }[]; nextPageToken?: string }>(
        "kernels.KernelsApiService/ListKernelSessionOutput",
        { userName: nguoi, kernelSlug: SLUG, pageSize: 200, ...(trang ? { pageToken: trang } : {}) },
        auth,
      );
      for (const f of o.files ?? []) {
        const tenRa = path.basename(f.fileName ?? "");
        if (!f.url || !/(^|\/)ket_qua\//.test(f.fileName ?? "")) continue;
        try {
          let r = await net.fetch(f.url);
          if (r.status === 401 || r.status === 403) r = await net.fetch(f.url, { headers: { Authorization: auth } });
          if (!r.ok) throw new Error(`HTTP ${r.status}`);
          const du = Buffer.from(await r.arrayBuffer());
          if (tenRa === "tom_tat.json" || tenRa === "log_to_mau.txt") {
            fs.mkdirSync(nhatKy, { recursive: true });
            fs.writeFileSync(path.join(nhatKy, tenRa), du);
            if (tenRa === "tom_tat.json") tomTat = JSON.parse(du.toString("utf8"));
            continue;
          }
          // đặt lại tên gốc: f03-anh-cu-to-mau.jpg -> <tên gốc>-to-mau.jpg
          const t = d.tep.find((x) => tenRa.startsWith(`${path.parse(x.ten).name}-to-mau`));
          const tenDep = t ? `${t.than}-to-mau${path.extname(tenRa)}` : tenRa;
          fs.writeFileSync(path.join(veDich, tenDep), du);
          tai.push(tenDep);
        } catch (e) {
          ghiNhatKy(`Tô màu: tải ${tenRa} lỗi: ${(e as Error).message}`);
        }
      }
      trang = o.nextPageToken || undefined;
    } while (trang);
    const hong = (tomTat.tep ?? []).filter((x) => !x.dat).map((x) => {
      const t = d.tep.find((y) => y.ten === x.ten);
      return `${t?.goc ?? x.ten}: ${x.loi ?? "lỗi"}`;
    });
    const ok = tai.length > 0;
    const ghiChu = ok
      ? `xong ${tai.length}/${d.tep.length} tệp ở ${veDich}${hong.length ? `; hỏng: ${hong.slice(0, 6).join("; ")}` : ""}`
      : `Kaggle ${st}${s.failureMessage ? `: ${s.failureMessage}` : ""}, không ra tệp nào (xem log_to_mau.txt ở viec\\xong\\${d.ten}-nhat-ky\\)`;
    await this.ketThuc(d, ok, ghiChu, tai, veDich, hong);
    return true;
  }

  private async ketThuc(d: DangTo, ok: boolean, loi: string, tep: string[] = [], ve = "", hong: string[] = []): Promise<void> {
    const g = thuMucViec();
    const tom = { viec: `${d.ten}.json`, loai: "to-mau", xong: bayGio(), dat: ok, ghi_chu: loi, tep, ve, hong, nhan: "đã tô màu (mô hình Zhang và cộng sự 2016)" };
    if (ok) ghiJson(path.join(g, "xong", `${d.ten}.ket-qua.json`), tom);
    else fs.writeFileSync(path.join(g, "loi", `${d.ten}.loi.txt`), `${bayGio()} ${loi}\n`, "utf8");
    ghiJson(path.join(g, ok ? "da-lam" : "loi", `${d.ten}-${Date.now()}.json`), d.viec);
    for (const f of fs.readdirSync(path.join(g, "dang"))) {
      if (f.startsWith(`${d.ten}-`) && f.endsWith(".json")) fs.rmSync(path.join(g, "dang", f), { force: true });
    }
    fs.rmSync(tepDang(), { force: true });
    fs.rmSync(path.join(g, "tam", `to-mau-${d.ten}`), { recursive: true, force: true });
    await this.xoaBo(d.boDuLieu);
    this.loiGanNhat = ok ? undefined : loi;
    ghiNhatKy(`Tô màu: ${d.ten} ${ok ? "XONG" : "HỎNG"}: ${loi}`);
  }
}
