// Nhận phiếu việc xưởng thả vào canh-ai\phieu\*.json: thêm cảnh, làm lại, bỏ, gắn tệp, chọn bản.
// Nhận cả tệp việc kiểu cũ của xưởng (jobs_*.json của Kaggle, Modal: {"jobs":[{"id","prompt","image","seed"}]}).
import fs from "node:fs";
import path from "node:path";
import { doVideo, tamGhep } from "./ffmpeg";
import {
  bayGio, chuyenTep, docJson, duongDan, ghiNhatKy, gioVN, laTramTaiVe, layCanh, luuCanh, tenAnToan, tenVideoMoi, themKetQua,
} from "./kho";
import { MO_HINH_TRAM, MOI_TRAM, type CanhAi, type TramId, type TuyChon } from "./kieu";

type Tho = Record<string, unknown>;

const chu = (x: unknown): string => (typeof x === "string" ? x.trim() : "");
const so = (x: unknown): number | undefined => (typeof x === "number" && Number.isFinite(x) ? x : undefined);

function tram(x: unknown): TramId | undefined {
  const t = chu(x).toLowerCase();
  if (t === "anh_song" || t === "anhsong" || t === "chieu-sau") return "anh-song";
  if (t === "kaggle-gpu" || t === "kaggle-tpu") return "kaggle";
  return (MOI_TRAM as readonly string[]).includes(t) ? (t as TramId) : undefined;
}

function dsTram(x: unknown): TramId[] {
  return Array.isArray(x) ? x.map(tram).filter((t): t is TramId => !!t) : [];
}

/** Tải ảnh khung đầu (đường dẫn trên máy hoặc link) về kho\anh\<id>.<đuôi>. */
async function layAnh(nguon: string, id: string): Promise<string> {
  if (!nguon) return "";
  const duoi = (/\.(jpe?g|png|webp)(?:$|\?)/i.exec(nguon)?.[1] ?? "jpg").toLowerCase().replace("jpeg", "jpg");
  const dich = path.join(duongDan.anh(), `${tenAnToan(id)}.${duoi}`);
  if (/^https?:\/\//i.test(nguon)) {
    const r = await fetch(nguon, { redirect: "follow" });
    if (!r.ok) throw new Error(`tải ảnh ${nguon}: HTTP ${r.status}`);
    fs.writeFileSync(dich, Buffer.from(await r.arrayBuffer()));
    return dich;
  }
  if (!fs.existsSync(nguon)) throw new Error(`không thấy ảnh ${nguon}`);
  if (path.resolve(nguon) !== path.resolve(dich)) fs.copyFileSync(nguon, dich);
  return dich;
}

const TUY_CHON_KHOA = ["che_do", "steps", "guidance", "guidance_2", "w", "h", "frames", "fps", "kieu", "huong", "suong", "lua", "bui"];

function layTuyChon(...nguon: Tho[]): TuyChon {
  const t: TuyChon = {};
  for (const n of nguon) {
    if (!n) continue;
    for (const k of TUY_CHON_KHOA) if (n[k] !== undefined) t[k] = n[k];
    const tc = n.tuy_chon ?? n.tuyChon;
    if (tc && typeof tc === "object") Object.assign(t, tc);
  }
  return t;
}

/** Mặc định dự phòng: có ảnh khung đầu thì Modal → ZeroGPU → ảnh sống; không ảnh thì chỉ Kaggle. */
function duPhongMacDinh(t: TramId, coAnh: boolean): TramId[] {
  const ds: TramId[] = coAnh ? ["modal", "zerogpu", "anh-song"] : [];
  return ds.filter((x) => x !== t);
}

async function themCanh(raw: Tho, md: Tho, phimChung: string, tenPhieu: string): Promise<string> {
  const id = tenAnToan(chu(raw.id) || chu(raw.ma));
  if (!id || id === "x") throw new Error("cảnh thiếu id");
  const cu = layCanh(id);
  const prompt = chu(raw.prompt) || chu(raw.cau_lenh) || chu(raw.cauLenh) || cu?.prompt || "";
  const nguonAnh = chu(raw.anh) || chu(raw.image) || cu?.anh || "";
  const t = tram(raw.tram) ?? tram(md.tram) ?? (nguonAnh ? "modal" : "kaggle");
  const coAnh = !!nguonAnh;
  if (!prompt && t !== "anh-song" && !laTramTaiVe(t)) throw new Error(`cảnh ${id} thiếu câu lệnh`);
  if (!coAnh && (t === "modal" || t === "zerogpu" || t === "anh-song")) throw new Error(`cảnh ${id}: trạm ${t} cần ảnh khung đầu (anh)`);
  const lamLai = raw.lam_lai === true || raw.lamLai === true;
  if (cu && cu.trangThai !== "bo" && cu.trangThai !== "loi" && !lamLai) {
    // cảnh đã có: chỉ cập nhật mô tả, không chạy lại (muốn chạy lại thì "lam_lai": true hoặc lệnh lam-lai)
    return `${id}: đã có (${cu.trangThai}), bỏ qua`;
  }
  const anh = coAnh ? await layAnh(nguonAnh, id) : "";
  const duPhong = raw.du_phong !== undefined ? dsTram(raw.du_phong) : md.du_phong !== undefined ? dsTram(md.du_phong) : duPhongMacDinh(t, coAnh);
  const c: CanhAi = {
    id,
    phim: tenAnToan(chu(raw.phim) || phimChung || id.split(/[-_]/)[0]),
    moTa: chu(raw.mo_ta) || chu(raw.moTa) || undefined,
    prompt,
    neg: chu(raw.neg) || chu(md.neg) || undefined,
    anh: anh || undefined,
    giay: so(raw.giay) ?? so(md.giay) ?? 5,
    seed: so(raw.seed),
    tram: t,
    duPhong: duPhong.filter((x) => x !== t && (coAnh || (x !== "modal" && x !== "zerogpu" && x !== "anh-song"))),
    trangThai: laTramTaiVe(t) ? "cho-tai" : "cho",
    lanThu: (cu?.lanThu ?? 0) + (cu ? 1 : 0),
    tuyChon: layTuyChon(md, raw),
    ketQua: cu?.ketQua ?? [],
    chon: cu?.chon,
    nhatKy: cu?.nhatKy ?? [],
    taoLuc: cu?.taoLuc ?? bayGio(),
    capNhat: bayGio(),
    nguonPhieu: tenPhieu,
  };
  luuCanh(c, cu ? `nhận lại từ phiếu ${tenPhieu}, trạm ${t}` : `nhận từ phiếu ${tenPhieu}, trạm ${t}`);
  return `${id}: ${cu ? "làm lại" : "thêm"} (${t})`;
}

/** Gắn một tệp video có sẵn cho cảnh (xưởng tải ở Flow, Firefly, fal... về một chỗ khác Downloads). */
export async function ganTep(id: string, tep: string, t?: TramId, giuGoc = false): Promise<string> {
  const c = layCanh(id);
  if (!c) throw new Error(`không có cảnh ${id}`);
  if (!fs.existsSync(tep)) throw new Error(`không thấy tệp ${tep}`);
  const tr = t ?? (laTramTaiVe(c.tram) ? c.tram : "khac");
  const dich = tenVideoMoi(c, tr, path.extname(tep).toLowerCase() || ".mp4");
  chuyenTep(tep, dich, giuGoc);
  const d = await doVideo(dich);
  const tg = await tamGhep(dich, d.giay, dich.replace(/\.[^.]+$/, "_4khung.jpg"));
  themKetQua(c, { tep: dich, tram: tr, moHinh: MO_HINH_TRAM[tr], ...d, tamGhep: tg, luc: bayGio(), nguon: path.basename(tep) });
  return `${id}: gắn ${path.basename(tep)}`;
}

async function lamLenh(l: Tho): Promise<string> {
  const lam = chu(l.lam) || chu(l.lenh);
  const id = tenAnToan(chu(l.id));
  const c = layCanh(id);
  if (lam === "gan") return ganTep(id, chu(l.tep), tram(l.tram), l.giu_goc === true);
  if (!c) throw new Error(`không có cảnh ${id}`);
  if (lam === "lam-lai") {
    const t = tram(l.tram) ?? c.tram;
    c.tram = t;
    if (l.du_phong !== undefined) c.duPhong = dsTram(l.du_phong);
    if (chu(l.prompt)) c.prompt = chu(l.prompt);
    if (so(l.seed) !== undefined) c.seed = so(l.seed);
    if (l.tuy_chon && typeof l.tuy_chon === "object") c.tuyChon = { ...c.tuyChon, ...(l.tuy_chon as TuyChon) };
    c.trangThai = laTramTaiVe(t) ? "cho-tai" : "cho";
    c.lanThu++;
    luuCanh(c, `làm lại lần ${c.lanThu} ở ${t}${chu(l.ly_do) ? `: ${chu(l.ly_do)}` : ""}`);
    return `${id}: làm lại (${t})`;
  }
  if (lam === "bo") {
    c.trangThai = "bo";
    luuCanh(c, `bỏ${chu(l.ly_do) ? `: ${chu(l.ly_do)}` : ""}`);
    return `${id}: bỏ`;
  }
  if (lam === "chon") {
    const tep = chu(l.tep);
    const k = c.ketQua.find((x) => x.tep === tep || path.basename(x.tep) === tep);
    if (!k) throw new Error(`cảnh ${id} không có bản ${tep}`);
    c.chon = k.tep;
    luuCanh(c, `chọn bản ${path.basename(k.tep)}`);
    return `${id}: chọn ${path.basename(k.tep)}`;
  }
  throw new Error(`lệnh lạ: ${lam}`);
}

/** Đọc hết phiếu trong thư mục phieu\, xong thì chuyển sang da-nhan\ (hỏng thì loi\ kèm lý do). */
export async function nhanPhieu(): Promise<number> {
  const thu = duongDan.phieu();
  let dem = 0;
  for (const f of fs.readdirSync(thu)) {
    if (!f.toLowerCase().endsWith(".json")) continue;
    const tep = path.join(thu, f);
    // tệp đang được chép vào: chờ lượt sau
    const st = fs.statSync(tep);
    if (Date.now() - st.mtimeMs < 1500) continue;
    const kq: string[] = [];
    let hong = "";
    try {
      const p = docJson<Tho>(tep);
      if (!p || typeof p !== "object") throw new Error("không đọc được JSON");
      const md: Tho = { ...((p.mac_dinh as Tho) ?? {}) };
      // tệp việc kiểu cũ: các khóa chung đặt ở gốc
      for (const k of ["neg", "w", "h", "frames", "steps", "fps", "guidance", "guidance_2", "tram", "du_phong", "giay"]) {
        if (p[k] !== undefined && md[k] === undefined) md[k] = p[k];
      }
      const phim = chu(p.phim);
      const ds = (Array.isArray(p.canh) ? p.canh : Array.isArray(p.jobs) ? p.jobs : []) as Tho[];
      for (const raw of ds) {
        try {
          kq.push(await themCanh(raw, md, phim, f));
        } catch (e) {
          kq.push(`LỖI ${chu(raw.id)}: ${(e as Error).message}`);
        }
      }
      for (const l of (Array.isArray(p.lenh) ? p.lenh : []) as Tho[]) {
        try {
          kq.push(await lamLenh(l));
        } catch (e) {
          kq.push(`LỖI lệnh ${chu(l.lam)} ${chu(l.id)}: ${(e as Error).message}`);
        }
      }
      if (!ds.length && !(Array.isArray(p.lenh) && p.lenh.length)) throw new Error("phiếu không có cảnh (canh/jobs) hay lệnh (lenh) nào");
    } catch (e) {
      hong = (e as Error).message;
    }
    const dich = path.join(thu, hong ? "loi" : "da-nhan", `${gioVN().replace(/[/: ]/g, "")}_${f}`);
    try {
      fs.renameSync(tep, dich);
      fs.writeFileSync(`${dich}.ket-qua.txt`, (hong ? [`HỎNG: ${hong}`] : kq).join("\n") + "\n", "utf8");
    } catch {
      // không chuyển được (đang mở): lượt sau đọc lại, cảnh đã có thì bỏ qua
    }
    ghiNhatKy(`phiếu ${f}: ${hong ? `HỎNG ${hong}` : kq.join("; ")}`);
    dem++;
  }
  return dem;
}
