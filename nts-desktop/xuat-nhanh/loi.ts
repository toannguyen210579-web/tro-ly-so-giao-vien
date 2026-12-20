// XUẤT NHANH bằng ffmpeg (NTS Dựng Phim 0.10.3, 13/12/2026). Mã riêng Nguyen Toan Studio, không thuộc OpenReel.
//
// Vì sao: thư mục tự xuất (hang-dung) mở dự án trong cửa sổ trình dựng rồi xuất từng khung bằng trình duyệt; phim dài
// (cà phê 830 giây, 88 đoạn) hỏng 2/2 lần "The video export stopped responding" và lần thứ ba chạy quá 90 phút chưa xong.
// Phần này đọc thẳng tệp dự án .oreel, dựng bằng ffmpeg đi kèm app trong phần lõi (không cửa sổ, không phụ thuộc màn hình),
// theo đúng cách xưởng dựng trên máy làm việc (claude/cong-cu-dung-may-tu-bang-dung.py): mỗi khúc vài đoạn hình một lệnh ffmpeg,
// chữ và phụ đề vẽ bằng libass (phông Inter đóng kèm), nối khúc, ghép tiếng, ra thêm bản xem 720p.
// Chỉ nhận dự án "đơn giản" (một rãnh hình, không hiệu ứng, không chuyển cảnh, không khung khóa) như tệp bảng dựng của xưởng
// tạo ra; dự án khác trả lý do để app xuất theo cách cũ qua trình dựng.
import { spawn, type ChildProcess } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";

// ---------- kiểu dữ liệu tối thiểu của tệp dự án ----------
type Obj = Record<string, unknown>;
const laObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
const so = (v: unknown, md = 0): number => (typeof v === "number" && Number.isFinite(v) ? v : md);
const rong = (v: unknown): boolean =>
  v === undefined || v === null || v === false || v === 0 || v === "" ||
  (Array.isArray(v) && v.length === 0) || (laObj(v) && Object.keys(v).length === 0);

export interface PhongChu {
  ten: string; // tên tệp, vd Inter-Regular.ttf
  duLieu: Buffer;
}

interface Hinh {
  duongDan: string;
  laAnh: boolean;
  ss: number; // giây bắt đầu ở nguồn
  srcLen: number; // số giây nguồn dùng
  toc: number; // tốc độ (srcLen / độ dài trên phim)
  nguoc: boolean;
  sw: number; sh: number; ox: number; oy: number; // khung nguồn sau co giãn và vị trí trên khung phim
  het: boolean; // nằm hẳn ngoài khung → đen
  mau: string[]; // lọc màu (hiệu ứng contrast, saturation, sharpen của đoạn), áp trước khi đặt vào khung
}
interface Manh {
  f0: number;
  f1: number;
  hinh?: Hinh; // không có = khung đen
}
interface DongChu {
  t0: number;
  t1: number;
  kieu: string; // tên kiểu ASS
  chu: string; // đã thoát ký tự, có mã \an \pos nếu cần
  lop: number;
}
interface Tieng {
  duongDan: string;
  ss: number;
  dai: number;
  batDau: number;
  am: number;
}
export interface KeHoach {
  W: number;
  H: number;
  FPS: number;
  tongKhung: number;
  manh: Manh[];
  kieuAss: string[]; // dòng Style:
  dong: DongChu[];
  tieng: Tieng[];
}

export type KetQuaKiemTra = { duoc: true; ke: KeHoach } | { duoc: false; lyDo: string };

const KHOA_DU_AN = new Set(["id", "name", "createdAt", "modifiedAt", "settings", "mediaLibrary", "timeline", "textClips", "version", "description", "thumbnail"]);
const KHOA_DONG_TG = new Set(["tracks", "subtitles", "duration", "markers"]);
const KHOA_RANH = new Set(["id", "name", "type", "role", "mode", "clips", "transitions", "locked", "hidden", "muted", "solo", "height", "color", "volume", "pan"]);
const KHOA_DOAN = new Set(["id", "mediaId", "trackId", "startTime", "duration", "inPoint", "outPoint", "effects", "audioEffects", "transform", "volume", "keyframes", "speed", "reversed", "name", "label", "color", "locked", "linkedClipId", "groupId"]);
const KHOA_BIEN_DOI = new Set(["position", "scale", "rotation", "anchor", "opacity", "fitMode"]);
const KHOA_CHU = new Set(["id", "trackId", "startTime", "duration", "text", "style", "transform", "keyframes", "name", "locked"]);
const KHOA_KIEU_CHU = new Set(["fontFamily", "fontSize", "fontWeight", "fontStyle", "color", "strokeColor", "strokeWidth", "textAlign", "verticalAlign", "lineHeight", "letterSpacing", "backgroundBox", "backgroundColor", "shadowColor", "shadowBlur", "shadowOffsetX", "shadowOffsetY", "position", "safeMargin"]);

function khoaLa(o: Obj, cho: Set<string>, ten: string): string | null {
  for (const [k, v] of Object.entries(o)) {
    if (!cho.has(k) && !rong(v)) return `${ten} có mục "${k}" chưa hỗ trợ`;
  }
  return null;
}

/** Đường dẫn trong tệp dự án (dạng Windows) đổi theo máy đang chạy (để thử trên máy Linux). */
function duongDanMay(p: string): string {
  return path.sep === "/" ? p.replace(/\\/g, "/") : p;
}

/** Co nguồn vào khung phim như trình dựng (packages/core/src/video/canvas-fit.ts): mặc định "contain". */
function coVao(fit: unknown, sw: number, sh: number, W: number, H: number): [number, number] {
  if (!(sw > 0 && sh > 0)) return [W, H];
  const mode = !fit || fit === "none" ? "contain" : String(fit);
  if (mode === "stretch") return [W, H];
  const a = sw / sh;
  const theoCao = mode === "cover" ? a > W / H : a <= W / H;
  return theoCao ? [H * a, H] : [W, W / a];
}

const chan = (x: number) => Math.max(2, 2 * Math.round(x / 2));

/** Màu CSS (#RRGGBB, #RGB, rgba(...)) → màu ASS &HAABBGGRR. */
export function mauAss(css: unknown, md = "&H00FFFFFF"): string {
  if (typeof css !== "string") return md;
  const s = css.trim();
  let r = 255, g = 255, b = 255, a = 1;
  let m = /^#([0-9a-f]{3})$/i.exec(s);
  if (m) {
    const h = m[1];
    r = parseInt(h[0] + h[0], 16); g = parseInt(h[1] + h[1], 16); b = parseInt(h[2] + h[2], 16);
  } else if ((m = /^#([0-9a-f]{6})([0-9a-f]{2})?$/i.exec(s))) {
    r = parseInt(m[1].slice(0, 2), 16); g = parseInt(m[1].slice(2, 4), 16); b = parseInt(m[1].slice(4, 6), 16);
    if (m[2]) a = parseInt(m[2], 16) / 255;
  } else if ((m = /^rgba?\(([^)]+)\)$/i.exec(s))) {
    const p = m[1].split(",").map((x) => parseFloat(x));
    [r, g, b] = [p[0] || 0, p[1] || 0, p[2] || 0];
    if (p.length > 3 && Number.isFinite(p[3])) a = p[3];
  } else if (s === "transparent") {
    a = 0;
  } else {
    return md;
  }
  const hx = (n: number) => Math.max(0, Math.min(255, Math.round(n))).toString(16).toUpperCase().padStart(2, "0");
  return `&H${hx(255 * (1 - a))}${hx(b)}${hx(g)}${hx(r)}`;
}
const doTrong = (css: unknown): number => {
  const m = typeof css === "string" ? /^rgba\([^,]+,[^,]+,[^,]+,\s*([\d.]+)\s*\)$/i.exec(css.trim()) : null;
  if (m) return parseFloat(m[1]);
  if (css === "transparent") return 0;
  return typeof css === "string" && css ? 1 : 0;
};

/** Hiệu ứng màu của đoạn hình (OpenReel: contrast, saturation là hệ số, mặc định 1; sharpen là mức) → lọc ffmpeg.
 * 20/12/2026: bảng dựng xưởng "mau" {"tuong_phan", "bao_hoa", "net"} như dung_may2.py (eq + unsharp). Hiệu ứng khác: trả lý do. */
export function locMau(effects: unknown): string[] | string {
  if (!Array.isArray(effects) || !effects.length) return [];
  let tp = 1, bh = 1, net = 0;
  for (const e of effects as unknown[]) {
    if (!laObj(e) || e.enabled === false) continue;
    const pr = laObj(e.params) ? e.params : {};
    if (e.type === "contrast") tp *= so(pr.value, 1);
    else if (e.type === "saturation") bh *= so(pr.value, 1);
    else if (e.type === "sharpen") net += so(pr.amount, 0);
    else return `đoạn hình có hiệu ứng "${String(e.type)}" (xuất nhanh mới làm contrast, saturation, sharpen)`;
  }
  const ra: string[] = [];
  if (Math.abs(tp - 1) > 1e-4 || Math.abs(bh - 1) > 1e-4) ra.push(`eq=contrast=${tp.toFixed(4)}:saturation=${bh.toFixed(4)}`);
  if (net > 1e-4) ra.push(`unsharp=5:5:${Math.min(net, 3).toFixed(3)}:5:5:0`);
  return ra;
}

/** Cỡ chữ CSS (px) → cỡ chữ ASS: libass lấy cỡ = cao chữ trên + dưới (Inter ≈ 1,21 em). */
const CO_ASS = 1.21;

function thoatAss(t: string): string {
  return t.replace(/\\/g, "/").replace(/\{/g, "(").replace(/\}/g, ")").replace(/\r?\n/g, "\\N");
}

function gioAss(s: number): string {
  s = Math.max(0, s);
  const cs = Math.round(s * 100);
  const h = Math.floor(cs / 360000), m = Math.floor((cs % 360000) / 6000), sec = Math.floor((cs % 6000) / 100), c = cs % 100;
  return `${h}:${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}.${String(c).padStart(2, "0")}`;
}

const dam = (w: unknown): boolean => w === "bold" || w === "bolder" || (typeof w === "string" && Number(w) >= 600) || (typeof w === "number" && w >= 600);

/** Kiểm tra dự án có xuất nhanh được không, và lập kế hoạch dựng. kiemTep=false: không kiểm tệp nguồn có trên máy (chạy thử). */
export function kiemTra(duLieu: unknown, kiemTep = true): KetQuaKiemTra {
  const sai = (lyDo: string): KetQuaKiemTra => ({ duoc: false, lyDo });
  const goc = laObj(duLieu) ? duLieu : null;
  const p = goc && laObj(goc.project) ? goc.project : null;
  if (!p) return sai("không đọc được dự án");
  let l = khoaLa(p, KHOA_DU_AN, "dự án");
  if (l) return sai(l);
  const st = laObj(p.settings) ? p.settings : {};
  const W = Math.round(so(st.width)), H = Math.round(so(st.height)), FPS = so(st.frameRate);
  if (!(W > 0 && H > 0 && FPS > 0) || W % 2 || H % 2) return sai("cỡ khung, số hình/giây lạ");
  const tl = laObj(p.timeline) ? p.timeline : null;
  if (!tl || !Array.isArray(tl.tracks)) return sai("không có dòng thời gian");
  if ((l = khoaLa(tl, KHOA_DONG_TG, "dòng thời gian"))) return sai(l);
  const media = new Map<string, Obj>();
  for (const m of (laObj(p.mediaLibrary) && Array.isArray(p.mediaLibrary.items) ? p.mediaLibrary.items : []) as unknown[]) {
    if (laObj(m) && typeof m.id === "string") media.set(m.id, m);
  }
  const nguon = (mid: unknown): { duongDan: string; laAnh: boolean; w: number; h: number; dai: number } | string => {
    const m = typeof mid === "string" ? media.get(mid) : undefined;
    if (!m) return "đoạn trỏ tới tư liệu không có trong thư viện";
    const sf = laObj(m.sourceFile) ? m.sourceFile : {};
    const md = laObj(m.metadata) ? m.metadata : {};
    if (typeof sf.path !== "string" || !sf.path) return `tư liệu "${String(m.name)}" không có đường dẫn trên máy`;
    const dd = duongDanMay(sf.path);
    if (kiemTep && !fs.existsSync(dd)) return `không thấy tệp ${sf.path}`;
    return { duongDan: dd, laAnh: m.type === "image", w: so(md.width), h: so(md.height), dai: so(md.duration) };
  };

  const ranhHinh: Obj[] = [];
  const ranhTieng: Obj[] = [];
  const ranhChuAn = new Set<string>();
  for (const t of tl.tracks as unknown[]) {
    if (!laObj(t)) return sai("rãnh lạ");
    if ((l = khoaLa(t, KHOA_RANH, "rãnh"))) return sai(l);
    if (Array.isArray(t.transitions) && t.transitions.length) return sai("có chuyển cảnh");
    const clips = Array.isArray(t.clips) ? t.clips : [];
    if (t.type === "video") {
      if (t.hidden) continue;
      if (clips.length) ranhHinh.push(t);
    } else if (t.type === "audio") {
      if (t.muted || t.hidden) continue;
      if (so(t.volume, 1) !== 1 || so(t.pan) !== 0) return sai("rãnh tiếng có chỉnh âm lượng, cân trái phải");
      if (clips.length) ranhTieng.push(t);
    } else if (t.type === "text") {
      if (clips.length) return sai("rãnh chữ có đoạn chữ dạng khác");
      if (t.hidden && typeof t.id === "string") ranhChuAn.add(t.id);
    } else {
      if (clips.length) return sai(`có rãnh kiểu "${String(t.type)}"`);
    }
  }
  if (ranhHinh.length > 1) return sai("có hơn một rãnh hình");

  // ---- đoạn hình → mảnh liên tiếp theo khung ----
  const doanHinh = (ranhHinh[0]?.clips as Obj[] | undefined) ?? [];
  const xep = [...doanHinh].sort((a, b) => so(a.startTime) - so(b.startTime));
  const manh: Manh[] = [];
  let fCuoi = 0;
  for (const c of xep) {
    if (!laObj(c)) return sai("đoạn hình lạ");
    if ((l = khoaLa(c, KHOA_DOAN, "đoạn hình"))) return sai(l);
    if (so(c.volume) !== 0) return sai("đoạn hình có bật tiếng gốc");
    const bd = laObj(c.transform) ? c.transform : {};
    if ((l = khoaLa(bd, KHOA_BIEN_DOI, "biến đổi đoạn hình"))) return sai(l);
    if (so(bd.rotation) !== 0 || so(bd.opacity, 1) !== 1) return sai("đoạn hình có xoay hoặc làm mờ");
    const an = laObj(bd.anchor) ? bd.anchor : { x: 0.5, y: 0.5 };
    if (so(an.x, 0.5) !== 0.5 || so(an.y, 0.5) !== 0.5) return sai("đoạn hình đổi tâm xoay");
    const n = nguon(c.mediaId);
    if (typeof n === "string") return sai(n);
    const mau = locMau(c.effects);
    if (typeof mau === "string") return sai(mau);
    const t0 = so(c.startTime), dai = so(c.duration);
    if (!(dai > 0)) continue;
    let f0 = Math.round(t0 * FPS);
    const f1 = Math.round((t0 + dai) * FPS);
    if (f0 < fCuoi) {
      if (fCuoi - f0 > 1) return sai("các đoạn hình chồng lên nhau");
      f0 = fCuoi;
    }
    if (f1 <= f0) continue;
    if (f0 > fCuoi) manh.push({ f0: fCuoi, f1: f0 });
    const ip = so(c.inPoint), op = so(c.outPoint);
    let srcLen = op > ip ? op - ip : dai * so(c.speed, 1);
    let ss = ip;
    if (!n.laAnh && n.dai > 0) {
      ss = Math.min(ss, Math.max(0, n.dai - 0.12));
      srcLen = Math.min(srcLen, Math.max(0.04, n.dai - ss));
    }
    srcLen = Math.max(srcLen, 0.04);
    const sc = laObj(bd.scale) ? bd.scale : { x: 1, y: 1 };
    const vt = laObj(bd.position) ? bd.position : { x: 0, y: 0 };
    const [fw, fh] = coVao(bd.fitMode, n.w || W, n.h || H, W, H);
    const sw = chan(fw * so(sc.x, 1)), sh = chan(fh * so(sc.y, 1));
    const ox = Math.round(W / 2 + so(vt.x) - sw / 2), oy = Math.round(H / 2 + so(vt.y) - sh / 2);
    const het = ox >= W || oy >= H || ox + sw <= 0 || oy + sh <= 0;
    manh.push({ f0, f1, hinh: { duongDan: n.duongDan, laAnh: n.laAnh, ss, srcLen, toc: srcLen / dai, nguoc: c.reversed === true, sw, sh, ox, oy, het, mau } });
    fCuoi = f1;
  }
  let tong = so(tl.duration);
  if (!(tong > 0)) tong = fCuoi / FPS;
  const tongKhung = Math.round(tong * FPS);
  if (!(tongKhung > 0)) return sai("phim dài 0 giây");
  // cắt phần vượt quá độ dài phim, lấp đen phần còn thiếu
  const manh2: Manh[] = [];
  for (const m of manh) {
    if (m.f0 >= tongKhung) break;
    manh2.push({ ...m, f1: Math.min(m.f1, tongKhung) });
  }
  const cuoi = manh2.length ? manh2[manh2.length - 1].f1 : 0;
  if (cuoi < tongKhung) manh2.push({ f0: cuoi, f1: tongKhung });

  // ---- chữ và phụ đề → kiểu ASS và dòng ----
  const kieuAss: string[] = [];
  const kieuDaCo = new Map<string, string>();
  const layKieu = (o: {
    dam: boolean; co: number; mau: string; vien: string; doVien: number; hop: boolean; mauHop: string; bong: number; mauBong: string;
    canh: number; le: number; leDoc: number;
  }): string => {
    const k = JSON.stringify(o);
    const co = kieuDaCo.get(k);
    if (co) return co;
    const ten = `K${kieuDaCo.size + 1}`;
    kieuDaCo.set(k, ten);
    kieuAss.push(
      `Style: ${ten},Inter,${Math.round(o.co * CO_ASS)},${o.mau},${o.mau},${o.hop ? o.mauHop : o.vien},${o.mauBong},${o.dam ? -1 : 0},0,0,0,100,100,0,0,${o.hop ? 3 : 1},${o.doVien},${o.bong},${o.canh},${o.le},${o.le},${o.leDoc},1`,
    );
    return ten;
  };
  const dong: DongChu[] = [];
  for (const x of (Array.isArray(p.textClips) ? p.textClips : []) as unknown[]) {
    if (!laObj(x)) return sai("đoạn chữ lạ");
    if (typeof x.trackId === "string" && ranhChuAn.has(x.trackId)) continue;
    if ((l = khoaLa(x, KHOA_CHU, "đoạn chữ"))) return sai(l);
    const s = laObj(x.style) ? x.style : {};
    if ((l = khoaLa(s, KHOA_KIEU_CHU, "kiểu chữ"))) return sai(l);
    if (s.fontFamily && !/^inter$/i.test(String(s.fontFamily))) return sai(`chữ dùng phông "${String(s.fontFamily)}" (xuất nhanh mới có Inter)`);
    if (s.fontStyle && s.fontStyle !== "normal") return sai("chữ nghiêng");
    const canhChu = String(s.textAlign ?? "center");
    if (!["center", "left", "right"].includes(canhChu)) return sai(`chữ căn "${canhChu}"`);
    const bd = laObj(x.transform) ? x.transform : {};
    if ((l = khoaLa(bd, KHOA_BIEN_DOI, "biến đổi chữ"))) return sai(l);
    const sc = laObj(bd.scale) ? bd.scale : { x: 1, y: 1 };
    if (so(bd.rotation) !== 0 || so(bd.opacity, 1) !== 1 || so(sc.x, 1) !== 1 || so(sc.y, 1) !== 1) return sai("chữ có xoay, phóng hoặc làm mờ");
    const vt = laObj(bd.position) ? bd.position : { x: 0.5, y: 0.5 };
    const hop = laObj(s.backgroundBox) && doTrong(s.backgroundBox.color) > 0;
    const t0 = so(x.startTime), t1 = t0 + so(x.duration);
    if (!(t1 > t0) || typeof x.text !== "string" || !x.text.trim()) continue;
    const ten = layKieu({
      dam: dam(s.fontWeight), co: so(s.fontSize, 48), mau: mauAss(s.color), vien: mauAss(s.strokeColor, "&H00101010"),
      doVien: hop ? Math.max(2, Math.round(so((s.backgroundBox as Obj).paddingY, 6))) : Math.round(so(s.strokeWidth) * 0.75 * 10) / 10,
      hop, mauHop: hop ? mauAss((s.backgroundBox as Obj).color, "&H73000000") : "&H00000000",
      bong: 0, mauBong: "&H96000000", canh: 5, le: 0, leDoc: 0,
    });
    // như trình dựng (title-engine.ts): vị trí là điểm neo; căn trái thì chữ bắt đầu từ đó, căn phải thì kết thúc ở đó
    const px = Math.round(so(vt.x, 0.5) * W), py = Math.round(so(vt.y, 0.5) * H);
    const an = canhChu === "left" ? 4 : canhChu === "right" ? 6 : 5;
    dong.push({ t0, t1, kieu: ten, chu: `{\\an${an}\\pos(${px},${py})}${thoatAss(x.text)}`, lop: hop ? 2 : 1 });
  }
  for (const x of (Array.isArray(tl.subtitles) ? tl.subtitles : []) as unknown[]) {
    if (!laObj(x) || typeof x.text !== "string" || !x.text.trim()) continue;
    const s = laObj(x.style) ? x.style : {};
    if ((l = khoaLa(s, KHOA_KIEU_CHU, "kiểu phụ đề"))) return sai(l);
    if (s.fontFamily && !/^inter$/i.test(String(s.fontFamily))) return sai(`phụ đề dùng phông "${String(s.fontFamily)}"`);
    const t0 = so(x.startTime), t1 = so(x.endTime);
    if (!(t1 > t0)) continue;
    const hop = doTrong(s.backgroundColor) > 0;
    const vtri = String(s.position ?? "bottom");
    const canh = vtri === "top" ? 8 : vtri === "center" || vtri === "middle" ? 5 : 2;
    const bong = Math.max(Math.abs(so(s.shadowOffsetX)), Math.abs(so(s.shadowOffsetY)));
    const ten = layKieu({
      dam: dam(s.fontWeight), co: so(s.fontSize, 44), mau: mauAss(s.color), vien: mauAss(s.strokeColor, "&H00101010"),
      doVien: hop ? 8 : Math.round(so(s.strokeWidth, 3) * 0.75 * 10) / 10, hop, mauHop: hop ? mauAss(s.backgroundColor) : "&H00000000",
      bong: hop ? 0 : bong, mauBong: mauAss(s.shadowColor, "&H66000000"), canh, le: Math.round(W * 0.08), leDoc: Math.round(so(s.safeMargin, 0.06) * H),
    });
    dong.push({ t0, t1, kieu: ten, chu: thoatAss(x.text), lop: 0 });
  }

  // ---- tiếng ----
  const tieng: Tieng[] = [];
  for (const t of ranhTieng) {
    for (const c of t.clips as unknown[]) {
      if (!laObj(c)) return sai("đoạn tiếng lạ");
      if ((l = khoaLa(c, KHOA_DOAN, "đoạn tiếng"))) return sai(l);
      if (so(c.speed, 1) !== 1 || c.reversed === true) return sai("đoạn tiếng đổi tốc độ hoặc phát ngược");
      const n = nguon(c.mediaId);
      if (typeof n === "string") return sai(n);
      const dai = so(c.duration);
      if (!(dai > 0)) continue;
      tieng.push({ duongDan: n.duongDan, ss: so(c.inPoint), dai, batDau: so(c.startTime), am: so(c.volume, 1) });
    }
  }
  return { duoc: true, ke: { W, H, FPS, tongKhung, manh: manh2, kieuAss, dong, tieng } };
}

// ---------- dựng ----------
export interface XuatNhanhVao {
  ffmpeg: string;
  ke: KeHoach;
  thuMucRa: string;
  tenRa: string; // không đuôi
  phong: PhongChu[];
  signal?: AbortSignal;
  khiTienDo?: (f: number) => void;
  xemTruoc720?: boolean;
  songSong?: number;
  /** Phim lớn hơn ngưỡng này (MB) thì cắt thêm thành phần để máy làm việc lấy về được (mặc định 390). 0 = không cắt. */
  chiaPhanTrenMB?: number;
  ghiNhatKy?: (dong: string) => void;
}

interface Khuc {
  so: number;
  f0: number;
  f1: number;
  manh: Manh[];
}

function chiaKhuc(ke: KeHoach): Khuc[] {
  const ds: Khuc[] = [];
  let cur: Manh[] = [];
  let dauVao = 0;
  const day = () => {
    if (!cur.length) return;
    ds.push({ so: ds.length, f0: cur[0].f0, f1: cur[cur.length - 1].f1, manh: cur });
    cur = [];
    dauVao = 0;
  };
  const toiDaKhung = Math.round(40 * ke.FPS);
  for (const m of ke.manh) {
    if (cur.length && (dauVao >= 10 || m.f1 - cur[0].f0 > toiDaKhung)) day();
    cur.push(m);
    if (m.hinh && !m.hinh.het) dauVao++;
  }
  day();
  return ds;
}

const so3 = (x: number) => x.toFixed(3);

/** Lệnh ffmpeg cho một khúc (chạy trong thư mục tạm, tên tệp tương đối). */
export function lenhKhuc(ke: KeHoach, k: Khuc, tepAss: string | null, tepRa: string): string[] {
  const { W, H, FPS } = ke;
  const args = ["-hide_banner", "-nostdin", "-v", "error", "-y"];
  const loc: string[] = [];
  let vao = 0;
  k.manh.forEach((m, j) => {
    const N = m.f1 - m.f0;
    const h = m.hinh;
    if (!h || h.het) {
      loc.push(`color=c=black:s=${W}x${H}:r=${FPS},trim=end_frame=${N},setsar=1,setpts=PTS-STARTPTS[s${j}]`);
      return;
    }
    const hinhHoc: string[] = [`scale=${h.sw}:${h.sh}:flags=bicubic`, ...h.mau];
    if (!(h.sw === W && h.sh === H && h.ox === 0 && h.oy === 0)) {
      const x0 = Math.max(0, -h.ox), y0 = Math.max(0, -h.oy);
      const x1 = Math.min(h.sw, W - h.ox), y1 = Math.min(h.sh, H - h.oy);
      const cw = chan(x1 - x0), ch = chan(y1 - y0);
      const cx = Math.min(2 * Math.floor(x0 / 2), h.sw - cw), cy = Math.min(2 * Math.floor(y0 / 2), h.sh - ch);
      if (cw !== h.sw || ch !== h.sh) hinhHoc.push(`crop=${cw}:${ch}:${Math.max(0, cx)}:${Math.max(0, cy)}`);
      if (cw !== W || ch !== H) {
        const px = Math.min(Math.max(0, 2 * Math.floor(Math.max(0, h.ox) / 2)), W - cw);
        const py = Math.min(Math.max(0, 2 * Math.floor(Math.max(0, h.oy) / 2)), H - ch);
        hinhHoc.push(`pad=${W}:${H}:${px}:${py}:black`);
      }
    }
    hinhHoc.push("setsar=1");
    if (h.laAnh) {
      args.push("-loop", "1", "-framerate", String(FPS), "-t", so3(N / FPS + 0.3), "-i", h.duongDan);
      loc.push(`[${vao}:v]${hinhHoc.join(",")},fps=${FPS},trim=end_frame=${N},setpts=PTS-STARTPTS[s${j}]`);
    } else {
      args.push("-ss", so3(h.ss), "-t", so3(h.srcLen + 0.3), "-i", h.duongDan);
      const c = [`trim=duration=${so3(h.srcLen)}`, "setpts=PTS-STARTPTS", ...hinhHoc];
      if (h.nguoc) c.push("reverse");
      const toc = h.srcLen / (N / FPS);
      if (Math.abs(toc - 1) > 1e-4) c.push(`setpts=PTS/${toc.toFixed(6)}`);
      c.push(`fps=${FPS}`, `trim=end_frame=${N}`, `tpad=stop_mode=clone:stop=${N}`, `trim=end_frame=${N}`, "setpts=PTS-STARTPTS");
      loc.push(`[${vao}:v]${c.join(",")}[s${j}]`);
    }
    vao++;
  });
  const n = k.manh.length;
  let cuoi = "s0";
  if (n > 1) {
    loc.push(`${k.manh.map((_, j) => `[s${j}]`).join("")}concat=n=${n}:v=1:a=0[cv]`);
    cuoi = "cv";
  }
  loc.push(`[${cuoi}]${tepAss ? `ass=filename=${tepAss}:fontsdir=phong,` : ""}format=yuv420p[vo]`);
  args.push(
    "-filter_complex", loc.join(";"), "-map", "[vo]", "-frames:v", String(k.f1 - k.f0), "-r", String(FPS),
    "-c:v", "libx264", "-preset", "veryfast", "-crf", "18", "-g", String(Math.round(FPS * 2)), "-pix_fmt", "yuv420p",
    "-an", "-progress", "pipe:1", "-nostats", tepRa,
  );
  return args;
}

function assKhuc(ke: KeHoach, k: Khuc): string | null {
  const t0 = k.f0 / ke.FPS, t1 = k.f1 / ke.FPS;
  const ev = ke.dong
    .filter((d) => d.t1 > t0 && d.t0 < t1)
    .map((d) => `Dialogue: ${d.lop},${gioAss(Math.max(d.t0, t0) - t0)},${gioAss(Math.min(d.t1, t1) - t0)},${d.kieu},,0,0,0,,${d.chu}`);
  if (!ev.length) return null;
  return [
    "[Script Info]", "ScriptType: v4.00+", `PlayResX: ${ke.W}`, `PlayResY: ${ke.H}`, "WrapStyle: 0", "ScaledBorderAndShadow: yes", "",
    "[V4+ Styles]",
    "Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding",
    ...ke.kieuAss, "", "[Events]", "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text", ...ev, "",
  ].join("\n");
}

class LoiXuat extends Error {}

function chay(ffmpeg: string, args: string[], cwd: string, signal: AbortSignal | undefined, khiKhung?: (f: number) => void): Promise<void> {
  return new Promise((resolve, reject) => {
    let p: ChildProcess;
    try {
      p = spawn(ffmpeg, args, { cwd, windowsHide: true });
    } catch (e) {
      reject(e);
      return;
    }
    let loi = "";
    let du = "";
    const huy = () => p.kill();
    signal?.addEventListener("abort", huy, { once: true });
    p.stdout?.on("data", (b: Buffer) => {
      du += b.toString();
      const dong = du.split("\n");
      du = dong.pop() ?? "";
      for (const d of dong) {
        const m = /^frame=(\d+)/.exec(d.trim());
        if (m && khiKhung) khiKhung(Number(m[1]));
      }
    });
    p.stderr?.on("data", (b: Buffer) => {
      loi = (loi + b.toString()).slice(-4000);
    });
    p.on("error", (e) => {
      signal?.removeEventListener("abort", huy);
      reject(e);
    });
    p.on("close", (code) => {
      signal?.removeEventListener("abort", huy);
      if (signal?.aborted) reject(new LoiXuat("Cancelled"));
      else if (code === 0) resolve();
      else reject(new LoiXuat(`ffmpeg dừng (mã ${code}): ${loi.trim().split("\n").slice(-6).join(" | ")}`));
    });
  });
}

/** Cỡ mỗi phần khi cắt phim lớn (240 MB: mỗi lượt lấy tệp 500 MB lấy được 2 phần). */
export const CO_PHAN = 240 * 1024 * 1024;

/**
 * Cắt phim thành các phần p000, p001... trong thư mục "<tên>.phan" cạnh phim, kèm phan.txt (tên phim, số byte, SHA-256 cả phim,
 * cỡ từng phần) để máy làm việc lấy từng phần rồi ghép lại (cat p* > phim.mp4) và kiểm mã băm.
 * Thư mục phần tự xóa khi có tệp da-lay.txt trong đó hoặc sau 3 ngày (donPhanCu).
 */
export async function chiaPhan(tep: string, co = CO_PHAN): Promise<{ thuMuc: string; soPhan: number }> {
  const thuMuc = tep.replace(/\.mp4$/i, "") + ".phan";
  await fs.promises.rm(thuMuc, { recursive: true, force: true });
  await fs.promises.mkdir(thuMuc, { recursive: true });
  const bam = createHash("sha256");
  const coPhan: number[] = [];
  const fd = await fs.promises.open(tep, "r");
  try {
    const buf = Buffer.allocUnsafe(8 * 1024 * 1024);
    let so = 0;
    let dang: fs.promises.FileHandle | null = null;
    let daGhi = 0;
    for (;;) {
      const { bytesRead } = await fd.read(buf, 0, buf.length, null);
      if (!bytesRead) break;
      let o = 0;
      while (o < bytesRead) {
        if (!dang || daGhi >= co) {
          if (dang) { await dang.close(); coPhan.push(daGhi); }
          dang = await fs.promises.open(path.join(thuMuc, `p${String(so++).padStart(3, "0")}`), "w");
          daGhi = 0;
        }
        const n = Math.min(bytesRead - o, co - daGhi);
        const manh = buf.subarray(o, o + n);
        await dang.write(manh);
        bam.update(manh);
        daGhi += n;
        o += n;
      }
    }
    if (dang) { await dang.close(); coPhan.push(daGhi); }
  } finally {
    await fd.close();
  }
  const tong = coPhan.reduce((a, b) => a + b, 0);
  await fs.promises.writeFile(path.join(thuMuc, "phan.txt"), [
    `phim: ${path.basename(tep)}`,
    `byte: ${tong}`,
    `sha256: ${bam.digest("hex")}`,
    ...coPhan.map((b, i) => `p${String(i).padStart(3, "0")}: ${b}`),
    "Ghép: cat p[0-9][0-9][0-9] > phim.mp4 rồi so sha256. Lấy xong thì tạo tệp da-lay.txt trong thư mục này, app tự xóa thư mục.",
    "",
  ].join("\n"), "utf8");
  return { thuMuc, soPhan: coPhan.length };
}

/** Xóa thư mục phần đã lấy (có da-lay.txt) hoặc cũ hơn 3 ngày trong thư mục ra. */
export async function donPhanCu(thuMucRa: string, ngay = 3): Promise<string[]> {
  const daXoa: string[] = [];
  let ds: fs.Dirent[] = [];
  try {
    ds = await fs.promises.readdir(thuMucRa, { withFileTypes: true });
  } catch {
    return daXoa;
  }
  for (const d of ds) {
    if (!d.isDirectory() || !d.name.endsWith(".phan")) continue;
    const p = path.join(thuMucRa, d.name);
    try {
      const daLay = fs.existsSync(path.join(p, "da-lay.txt"));
      const cu = Date.now() - (await fs.promises.stat(p)).mtimeMs > ngay * 86400e3;
      if (daLay || cu) {
        await fs.promises.rm(p, { recursive: true, force: true });
        daXoa.push(d.name);
      }
    } catch {
      // bỏ qua thư mục đang bận
    }
  }
  return daXoa;
}

function tenKhongTrung(thuMuc: string, ten: string, duoi: string): string {
  let p = path.join(thuMuc, `${ten}.${duoi}`);
  for (let i = 2; fs.existsSync(p); i++) p = path.join(thuMuc, `${ten}-${i}.${duoi}`);
  return p;
}

/** Dựng phim theo kế hoạch. Trả đường dẫn phim ra (và bản xem 720p nếu có). */
export async function xuatNhanh(v: XuatNhanhVao): Promise<{ tepRa: string; tepXem: string | null; giay: number }> {
  const { ke, ffmpeg, signal } = v;
  const batDau = Date.now();
  await fs.promises.mkdir(v.thuMucRa, { recursive: true });
  const tepRa = tenKhongTrung(v.thuMucRa, v.tenRa, "mp4");
  const tenThat = path.basename(tepRa, ".mp4");
  const tepTienDo = path.join(v.thuMucRa, `${tenThat}.tien-do.txt`);
  const tam = path.join(v.thuMucRa, `.nts-tam-${tenThat}-${batDau}`);
  await fs.promises.mkdir(path.join(tam, "phong"), { recursive: true });
  for (const f of v.phong) await fs.promises.writeFile(path.join(tam, "phong", f.ten), f.duLieu);
  const khuc = chiaKhuc(ke);
  const tongKhung = ke.tongKhung;
  const daXong = new Map<number, number>();
  let phanSau = 0; // phần sau dựng hình (tiếng, ghép, bản xem): 0..1
  const tiLe = () => {
    let f = 0;
    for (const x of daXong.values()) f += x;
    return Math.min(1, (0.86 * f) / tongKhung + 0.14 * phanSau);
  };
  const gioVN = (t: number) => new Date(t).toLocaleTimeString("vi-VN", { hour12: false });
  let buoc = "dựng hình";
  let lanGhi = 0;
  const ghiTienDo = (cuoiCung?: string) => {
    const now = Date.now();
    if (!cuoiCung && now - lanGhi < 4000) return;
    lanGhi = now;
    const r = tiLe();
    v.khiTienDo?.(r);
    const troi = (now - batDau) / 60000;
    const con = r > 0.03 ? (troi / r) * (1 - r) : NaN;
    const noiDung = [
      "NTS Dựng Phim - xuất nhanh bằng ffmpeg",
      `Phim: ${tenThat}.mp4 (${(tongKhung / ke.FPS).toFixed(1)} giây, ${ke.W}x${ke.H}, ${ke.FPS} hình/giây, ${ke.manh.length} mảnh, ${khuc.length} khúc)`,
      `Bắt đầu: ${gioVN(batDau)}`,
      cuoiCung ?? `Đang: ${buoc}, ${Math.round(r * 100)}%${Number.isFinite(con) ? `, ước còn ${Math.max(1, Math.round(con))} phút` : ""} (ghi lúc ${gioVN(now)})`,
      "",
    ].join("\n");
    try {
      fs.writeFileSync(tepTienDo, noiDung, "utf8");
    } catch {
      // không ghi được tệp tiến độ thì vẫn xuất
    }
  };
  ghiTienDo();
  try {
    // 1. dựng từng khúc (song song)
    const songSong = Math.max(1, v.songSong ?? 2);
    let ke_ = 0;
    const loiDau: unknown[] = [];
    const tho = async () => {
      for (;;) {
        if (loiDau.length || signal?.aborted) return;
        const i = ke_++;
        if (i >= khuc.length) return;
        const k = khuc[i];
        const ass = assKhuc(ke, k);
        const tenAss = ass ? `k${String(k.so).padStart(3, "0")}.ass` : null;
        if (ass && tenAss) await fs.promises.writeFile(path.join(tam, tenAss), ass, "utf8");
        const tenMp4 = `k${String(k.so).padStart(3, "0")}.mp4`;
        try {
          await chay(ffmpeg, lenhKhuc(ke, k, tenAss, tenMp4), tam, signal, (f) => {
            daXong.set(k.so, Math.min(f, k.f1 - k.f0));
            ghiTienDo();
          });
        } catch (e) {
          loiDau.push(e instanceof Error ? new LoiXuat(`khúc ${k.so + 1}/${khuc.length} (giây ${(k.f0 / ke.FPS).toFixed(1)}–${(k.f1 / ke.FPS).toFixed(1)}): ${e.message}`) : e);
          return;
        }
        daXong.set(k.so, k.f1 - k.f0);
        buoc = `dựng hình (xong khúc ${daXong.size}/${khuc.length})`;
        ghiTienDo();
      }
    };
    await Promise.all(Array.from({ length: Math.min(songSong, khuc.length) }, () => tho()));
    if (signal?.aborted) throw new LoiXuat("Cancelled");
    if (loiDau.length) throw loiDau[0];

    // 2. nối khúc
    buoc = "nối khúc";
    ghiTienDo();
    await fs.promises.writeFile(path.join(tam, "noi.txt"), khuc.map((k) => `file 'k${String(k.so).padStart(3, "0")}.mp4'\n`).join(""), "utf8");
    await chay(ffmpeg, ["-hide_banner", "-nostdin", "-v", "error", "-y", "-f", "concat", "-safe", "0", "-i", "noi.txt", "-c", "copy", "hinh.mp4"], tam, signal);
    for (const k of khuc) await fs.promises.rm(path.join(tam, `k${String(k.so).padStart(3, "0")}.mp4`), { force: true });
    phanSau = 0.15;

    // 3. tiếng
    buoc = "trộn tiếng";
    ghiTienDo(undefined);
    const tong = tongKhung / ke.FPS;
    const aArgs = ["-hide_banner", "-nostdin", "-v", "error", "-y"];
    const aLoc: string[] = [];
    ke.tieng.forEach((t, i) => {
      aArgs.push("-ss", so3(t.ss), "-t", so3(t.dai + 0.1), "-i", t.duongDan);
      const tre = Math.max(0, Math.round(t.batDau * 1000));
      aLoc.push(`[${i}:a]atrim=duration=${so3(t.dai)},asetpts=PTS-STARTPTS,aresample=48000,aformat=channel_layouts=stereo,volume=${t.am}${tre ? `,adelay=delays=${tre}:all=1` : ""}[a${i}]`);
    });
    if (ke.tieng.length) {
      aLoc.push(`${ke.tieng.map((_, i) => `[a${i}]`).join("")}${ke.tieng.length > 1 ? `amix=inputs=${ke.tieng.length}:normalize=0:dropout_transition=0,` : ""}apad,atrim=duration=${so3(tong)}[ao]`);
    } else {
      aLoc.push(`anullsrc=r=48000:cl=stereo,atrim=duration=${so3(tong)}[ao]`);
    }
    aArgs.push("-filter_complex", aLoc.join(";"), "-map", "[ao]", "-c:a", "aac", "-b:a", "192k", "tieng.m4a");
    await chay(ffmpeg, aArgs, tam, signal);
    phanSau = 0.25;

    // 4. ghép hình + tiếng ra tệp tạm rồi đổi tên (thư mục ra không thấy tệp dở)
    buoc = "ghép hình và tiếng";
    ghiTienDo();
    const tepDo = path.join(tam, "phim.mp4");
    await chay(ffmpeg, ["-hide_banner", "-nostdin", "-v", "error", "-y", "-i", "hinh.mp4", "-i", "tieng.m4a", "-map", "0:v", "-map", "1:a",
      "-c", "copy", "-t", so3(tong), "-movflags", "+faststart", "phim.mp4"], tam, signal);
    await fs.promises.rm(path.join(tam, "hinh.mp4"), { force: true });
    await fs.promises.rename(tepDo, tepRa);
    phanSau = 0.4;

    // 5. bản xem 720p (để soát nhanh, gửi qua mạng)
    let tepXem: string | null = null;
    if (v.xemTruoc720 !== false && ke.H > 720) {
      buoc = "làm bản xem 720p";
      ghiTienDo();
      const xem = tenKhongTrung(v.thuMucRa, `${tenThat}-xem-720p`, "mp4");
      await chay(ffmpeg, ["-hide_banner", "-nostdin", "-v", "error", "-y", "-i", tepRa, "-vf", "scale=-2:720:flags=bicubic",
        "-c:v", "libx264", "-preset", "veryfast", "-crf", "26", "-c:a", "aac", "-b:a", "128k", "-movflags", "+faststart",
        "-progress", "pipe:1", "-nostats", path.join(tam, "xem.mp4")], tam, signal, (f) => {
        phanSau = 0.4 + 0.6 * Math.min(1, f / tongKhung);
        ghiTienDo();
      });
      await fs.promises.rename(path.join(tam, "xem.mp4"), xem);
      tepXem = xem;
    }
    // 6. phim lớn: cắt thêm thành phần (công cụ chuyển tệp sang máy làm việc chỉ nhận tệp dưới 400 MB)
    let ghiChuPhan = "";
    const nguong = v.chiaPhanTrenMB ?? 390;
    if (nguong > 0 && (await fs.promises.stat(tepRa)).size > nguong * 1e6) {
      buoc = "cắt phần để chuyển";
      ghiTienDo();
      const p = await chiaPhan(tepRa);
      ghiChuPhan = `; phần để chuyển: ${path.basename(p.thuMuc)}\\ (${p.soPhan} phần)`;
    }
    phanSau = 1;
    const giay = (Date.now() - batDau) / 1000;
    ghiTienDo(`XONG lúc ${gioVN(Date.now())}, mất ${(giay / 60).toFixed(1)} phút. Phim: ${path.basename(tepRa)}${tepXem ? `; bản xem: ${path.basename(tepXem)}` : ""}${ghiChuPhan}`);
    v.ghiNhatKy?.(`xuất nhanh xong ${path.basename(tepRa)} trong ${(giay / 60).toFixed(1)} phút`);
    return { tepRa, tepXem, giay };
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    ghiTienDo(`HỎNG lúc ${gioVN(Date.now())}: ${msg}`);
    throw e;
  } finally {
    await fs.promises.rm(tam, { recursive: true, force: true }).catch(() => undefined);
  }
}
