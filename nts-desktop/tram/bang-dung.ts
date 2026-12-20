// Đổi BẢNG DỰNG của xưởng phim thành dự án .oreel ngay trong app (20/12/2026), thay cho công cụ Python
// cong-cu/bang-dung/bang_dung_sang_oreel.py ở máy làm việc: xưởng thả việc {"loai": "dung", "bang": {...}} (hoặc "tep_bang")
// vào thư mục viec\, app đo vật liệu ngay trên ổ D (ffmpeg đi kèm), soạn tệp .oreel rồi đặt vào thư mục tự xuất hang-dung;
// xuất nhanh dựng ra hang-dung\xong\<tên>.mp4. Cách đọc bảng giữ đúng như công cụ Python (xem chú thích ở tệp đó).
// Mã riêng của Nguyen Toan Studio.
import { app } from "electron";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { chayFfmpeg } from "./ffmpeg";
import { duongDan, khoGoc, videoDung } from "./kho";
import type { CanhAi } from "./kieu";

const SCHEMA_VERSION = "1.2.0";
const READER_VERSION = "1.3.0";
const DUOI_ANH = /\.(jpe?g|png|webp|bmp)$/i;

type J = Record<string, unknown>;
interface SoDo {
  duration: number;
  width: number;
  height: number;
  frameRate: number;
  codec: string;
  sampleRate: number;
  channels: number;
  fileSize: number;
  hasVideo: boolean;
  hasAudio: boolean;
  mtime: number;
}

const uid = () => crypto.randomUUID();
const tron = (x: number, n: number) => Math.round(x * 10 ** n) / 10 ** n;

const daDo = new Map<string, SoDo>();
/** Đo tệp trên máy bàn bằng ffmpeg đi kèm app: độ dài, cỡ khung, số hình/giây, tiếng. */
export async function doTep(f: string): Promise<SoDo> {
  const co = daDo.get(f);
  if (co) return co;
  if (!fs.existsSync(f)) throw new Error(`không thấy vật liệu ${f}`);
  const { loi } = await chayFfmpeg(["-i", f], 60);
  const d = /Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/.exec(loi);
  let giay = d ? Number(d[1]) * 3600 + Number(d[2]) * 60 + Number(d[3]) : 0;
  const dongV = /Stream[^\n]*Video:[^\n]*/.exec(loi)?.[0] ?? "";
  const dongA = /Stream[^\n]*Audio:[^\n]*/.exec(loi)?.[0] ?? "";
  const v = /\b(\d{2,5})x(\d{2,5})\b/.exec(dongV.replace(/\b0x[0-9a-f]+/gi, ""));
  const fps = /([\d.]+)\s*fps/.exec(dongV);
  const anh = DUOI_ANH.test(f);
  if (anh) giay = 36000; // ảnh tĩnh: giữ bao lâu cũng được
  if (!giay) throw new Error(`không đo được độ dài ${f}`);
  const st = fs.statSync(f);
  const m: SoDo = {
    duration: giay,
    width: v ? Number(v[1]) : 0,
    height: v ? Number(v[2]) : 0,
    frameRate: fps ? tron(Number(fps[1]), 3) : 30,
    codec: (/(?:Video|Audio):\s*([a-z0-9_]+)/i.exec(dongV || dongA)?.[1] ?? "").toLowerCase(),
    sampleRate: Number(/(\d{4,6}) Hz/.exec(dongA)?.[1] ?? 48000),
    channels: /\bmono\b/.test(dongA) ? 1 : 2,
    fileSize: st.size,
    hasVideo: Boolean(v),
    hasAudio: Boolean(dongA),
    mtime: Math.floor(st.mtimeMs),
  };
  daDo.set(f, m);
  return m;
}

const KIEU_CHU: Record<string, [number, string, string, number, number, string]> = {
  "tit-nho": [34, "bold", "#F0C860", 0.5, 0.37, "center"],
  "tit-lon": [118, "bold", "#FFFFFF", 0.5, 0.5, "center"],
  "tit-phu": [40, "normal", "#E8E8E8", 0.5, 0.62, "center"],
  "chuong-so": [30, "bold", "#F0C860", 0.5, 0.075, "center"],
  "chuong-ten": [54, "bold", "#FFFFFF", 0.5, 0.14, "center"],
  the: [86, "bold", "#FFFFFF", 0.5, 0.435, "center"],
  "the-phu": [40, "normal", "#E0E0E0", 0.5, 0.537, "center"],
  "nhan-ai": [30, "normal", "#FFFFFF", 0.86, 0.06, "center"],
  "chu-thich": [22, "bold", "#FFFFFF", 0.025, 0.051, "left"],
  nguon: [18, "normal", "#E6E6E6", 0.025, 0.098, "left"],
};
const HOP_CHU: Record<string, J> = {
  "nhan-ai": { color: "rgba(0,0,0,0.55)", paddingX: 14, paddingY: 6, radius: 6 },
  "chu-thich": { color: "rgba(0,0,0,0.6)", paddingX: 10, paddingY: 9, radius: 2 },
  nguon: { color: "rgba(0,0,0,0.6)", paddingX: 8, paddingY: 7, radius: 2 },
};
const KHOA_BANG = new Set(["ten", "rong", "cao", "fps", "goc_may", "goc_d", "tieng", "canh", "phu_de", "chu", "nhan_ai", "kho_canh_may", "ngon_ngu", "mau", "ghi_chu"]);
const KHOA_CANH = new Set(["so", "t0", "t1", "doan", "phu_de_thap", "ghi_chu"]);
const KHOA_DOAN = new Set(["tep", "ss", "n", "sp", "ee", "fit", "hold", "pp", "rev", "crop", "ai", "cap", "cred", "mau", "ghi_chu"]);

function chuClip(trackId: string, t0: number, t1: number, text: string, kieu: string, y?: number): J {
  const k = KIEU_CHU[kieu];
  if (!k) throw new Error(`kiểu chữ lạ "${kieu}" (có: ${Object.keys(KIEU_CHU).join(", ")})`);
  const [size, weight, color, x, y0, canh] = k;
  return {
    id: uid(), trackId, startTime: tron(t0, 3), duration: tron(t1 - t0, 3), text,
    style: {
      fontFamily: "Inter", fontSize: size, fontWeight: weight, fontStyle: "normal", color, strokeColor: "#101010",
      strokeWidth: size >= 40 ? 3 : 2, textAlign: canh, verticalAlign: "middle", lineHeight: 1.2, letterSpacing: 0,
      ...(HOP_CHU[kieu] ? { backgroundBox: { ...HOP_CHU[kieu] } } : {}),
    },
    transform: { position: { x, y: y ?? y0 }, scale: { x: 1, y: 1 }, rotation: 0, anchor: { x: 0.5, y: 0.5 }, opacity: 1 },
    keyframes: [],
  };
}

function bienDoi(crop: unknown, w: number, h: number): J {
  let pos = { x: 0, y: 0 };
  let sc = 1;
  if (Array.isArray(crop) && crop.length >= 3) {
    const [cx, cy, z] = crop.map(Number);
    sc = z;
    const limX = ((sc - 1) * w) / 2;
    const limY = ((sc - 1) * h) / 2;
    pos = { x: Math.max(-limX, Math.min(limX, (0.5 - cx) * w * sc)), y: Math.max(-limY, Math.min(limY, (0.5 - cy) * h * sc)) };
  }
  return { position: pos, scale: { x: sc, y: sc }, rotation: 0, anchor: { x: 0.5, y: 0.5 }, opacity: 1, fitMode: "cover" };
}

function hieuUngMau(mau: unknown): J[] {
  if (!mau || typeof mau !== "object") return [];
  const m = mau as J;
  const ra: J[] = [];
  for (const [khoa, kieu, md] of [["tuong_phan", "contrast", 1], ["bao_hoa", "saturation", 1], ["net", "sharpen", 0]] as const) {
    const v = m[khoa];
    if (v === undefined || v === null || Math.abs(Number(v) - md) < 1e-6) continue;
    ra.push({ id: uid(), type: kieu, params: { [kieu === "sharpen" ? "amount" : "value"]: tron(Number(v), 4) }, enabled: true });
  }
  return ra;
}

/** Thư mục tự xuất (hang-dung) theo cấu hình thư mục theo dõi của app; không có thì dùng chỗ mặc định cạnh kho cảnh. */
export function thuMucHangDung(): { vao: string; ra: string } {
  try {
    const ch = JSON.parse(fs.readFileSync(path.join(app.getPath("userData"), "watch-folders.json"), "utf8")) as { folders?: J[] };
    const f = (ch.folders ?? []).find((x) => x.id === "nts-hang-dung") ?? (ch.folders ?? []).find((x) => x.kind === "export" && !x.paused);
    if (f && typeof f.path === "string") return { vao: f.path, ra: typeof f.outputDir === "string" && f.outputDir ? f.outputDir : path.join(f.path, "xong") };
  } catch {
    // chưa có cấu hình
  }
  const vao = path.join(path.dirname(khoGoc()), "hang-dung");
  return { vao, ra: path.join(vao, "xong") };
}

export interface KetQuaDung {
  oreel: string;
  mp4: string;
  canh: number;
  doan_hinh: number;
  dong_chu: number;
  chu_thich: number;
  phu_de: number;
  giay: number;
  ai_giay: number;
  ai_phan_tram: number;
  canh_bao: string[];
}

/** Soạn dự án .oreel từ bảng dựng (vật liệu đọc thẳng trên ổ D theo goc_d). */
export async function bangDungSangOreel(B: J, ra: string): Promise<KetQuaDung> {
  const W = Number(B.rong ?? 1920);
  const H = Number(B.cao ?? 1080);
  const FPS = Number(B.fps ?? 30);
  const ds = B.canh as J[];
  if (!B.ten || typeof B.ten !== "string") throw new Error("bảng dựng thiếu \"ten\"");
  if (!Array.isArray(ds) || !ds.length) throw new Error("bảng dựng thiếu mảng \"canh\"");
  if (typeof B.goc_d !== "string" || !B.goc_d) throw new Error("bảng dựng thiếu \"goc_d\" (thư mục vật liệu trên ổ D)");
  const gocD = B.goc_d.replace(/[\\/]+$/, "");
  const khoaLa = new Set<string>();
  for (const k of Object.keys(B)) if (!KHOA_BANG.has(k)) khoaLa.add(`bang:${k}`);
  for (const cn of ds) {
    for (const k of Object.keys(cn)) if (!KHOA_CANH.has(k)) khoaLa.add(`canh:${k}`);
    for (const s of (cn.doan as J[]) ?? []) for (const k of Object.keys(s)) if (!KHOA_DOAN.has(k)) khoaLa.add(`doan:${k}`);
  }
  const mauChung = B.mau || null;
  const now = Date.now();
  const media = new Map<string, J>();

  const doNguon = async (rel: string): Promise<{ m: SoDo; dPath: string; thu: string }> => {
    if (rel.startsWith("ai:")) {
      const ma = rel.slice(3);
      let c: CanhAi;
      try {
        c = JSON.parse(fs.readFileSync(duongDan.canh(ma), "utf8").replace(/^\uFEFF/, "")) as CanhAi;
      } catch {
        throw new Error(`không thấy cảnh AI ${ma} trong kho canh-ai`);
      }
      const k = videoDung(c);
      if (!k) throw new Error(`cảnh AI ${ma} chưa có video (trạng thái ${c.trangThai})`);
      const m: SoDo = {
        duration: Number(k.giay), width: Number(k.rong), height: Number(k.cao), frameRate: Number(k.fps || 30), codec: "h264",
        sampleRate: 48000, channels: 2, fileSize: Number(k.byte || 0), hasVideo: true, hasAudio: Boolean(k.coTieng), mtime: Number(k.sua || 0),
      };
      return { m, dPath: k.tep, thu: path.win32.dirname(k.tep) };
    }
    const r = rel.replace(/\//g, "\\");
    const dPath = `${gocD}\\${r}`;
    const thu = r.includes("\\") ? r.slice(0, r.lastIndexOf("\\")) : "";
    return { m: await doTep(process.platform === "win32" ? dPath : path.join(gocD, rel)), dPath, thu };
  };

  const mediaId = async (rel: string, kind0: string): Promise<string> => {
    const co = media.get(rel);
    if (co) return co.id as string;
    const { m, dPath, thu } = await doNguon(rel);
    const id = uid();
    const ten = dPath.replace(/\//g, "\\").split("\\").pop() ?? rel;
    const kind = kind0 === "video" && DUOI_ANH.test(ten) ? "image" : kind0;
    media.set(rel, {
      id, name: ten, type: kind, fileHandle: null, blob: null, thumbnailUrl: null, waveformData: null,
      metadata: { duration: m.duration, width: m.width, height: m.height, frameRate: m.frameRate, codec: m.codec, sampleRate: m.sampleRate,
        channels: m.channels, fileSize: m.fileSize, hasVideo: m.hasVideo, hasAudio: m.hasAudio },
      sourceFile: { name: ten, size: m.fileSize, lastModified: m.mtime, path: dPath, folder: thu },
      importedAt: now, isPlaceholder: true,
    });
    return id;
  };

  const tHinh = uid();
  const tTieng = uid();
  const tChu = uid();
  const clips: J[] = [];
  const chu: J[] = [];
  const canhBao: string[] = [];
  let tongAi = 0;

  const themDoan = async (rel: string, start: number, outLen: number, ss: number, sp: number, rev: boolean, crop: unknown, hu: J[]) => {
    const mid = await mediaId(rel, "video");
    const c: J = {
      id: uid(), mediaId: mid, trackId: tHinh, startTime: tron(start, 4), duration: tron(outLen, 4), inPoint: tron(ss, 4),
      outPoint: tron(ss + outLen * sp, 4), effects: hu.map((h) => ({ ...h, id: uid() })), audioEffects: [], transform: bienDoi(crop, W, H),
      volume: 0, keyframes: [], speed: tron(sp, 5),
    };
    if (rev) c.reversed = true;
    clips.push(c);
  };

  const chuThich: [number, number, string, string][] = [];
  const canhBanDo: [number, number][] = [];
  for (const cn of ds) {
    const t0 = Number(cn.t0);
    const t1 = Number(cn.t1);
    const N = t1 - t0;
    const segs = (cn.doan as J[]) ?? [];
    if (!segs.length) throw new Error(`cảnh ${String(cn.so)}: không có đoạn nguồn`);
    if (cn.phu_de_thap || segs.some((x) => String(x.tep ?? "").startsWith("ban-do/"))) canhBanDo.push([t0, t1]);
    const cho = segs.map((s) => (s.n ? Number(s.n) : 0));
    const con = N - cho.reduce((a, b) => a + b, 0);
    if (cho.filter((x) => !x).length > 1) throw new Error(`cảnh ${String(cn.so)}: quá một đoạn bỏ trống n`);
    const lens = cho.map((x) => x || con);
    if (cho.every((x) => x)) lens[lens.length - 1] += N - lens.reduce((a, b) => a + b, 0);
    let t = t0;
    for (let i = 0; i < segs.length; i++) {
      const s = segs[i];
      const L = lens[i];
      const rel = String(s.tep ?? "");
      if (L <= 0.02) {
        canhBao.push(`canh ${String(cn.so)}: doan ${rel} qua ngan, bo`);
        continue;
      }
      const D = (await doNguon(rel)).m.duration;
      const ss = Number(s.ss ?? 0);
      const ee = s.ee ? Number(s.ee) : 0;
      const sp = Number(s.sp ?? 1);
      const avail = (ee || D) - ss;
      const crop = s.crop;
      const ai = Boolean(s.ai) || rel.startsWith("ai:");
      const rev = Boolean(s.rev);
      const hu = hieuUngMau("mau" in s ? s.mau : mauChung);
      if (s.fit) await themDoan(rel, t, L, ss, avail / L, rev, crop, hu);
      else if (s.pp) {
        const half = L / 2;
        const sp2 = Math.min(Math.max(avail / half, 0.45), 1.3);
        await themDoan(rel, t, half, ss, sp2, false, crop, hu);
        await themDoan(rel, t + half, L - half, ss, (sp2 * (L - half)) / half, true, crop, hu);
      } else {
        const need = L * sp;
        if (need <= avail + 0.02) await themDoan(rel, t, L, ss, sp, rev, crop, hu);
        else {
          // nguồn thiếu: phát hết phần có, rồi giữ gần như đứng khung cuối (đoạn 0,1 giây phát rất chậm)
          const play = Math.max(avail - 0.1, 0.05) / sp;
          await themDoan(rel, t, play, ss, sp, rev, crop, hu);
          const rest = L - play;
          await themDoan(rel, t + play, rest, ss + avail - 0.1, 0.1 / rest, rev, crop, hu);
          if (!s.hold) canhBao.push(`canh ${String(cn.so)}: nguon ${rel} thieu ${(need - avail).toFixed(1)}s, da giu khung cuoi`);
        }
      }
      if (ai) {
        chu.push(chuClip(tChu, t + 0.1, t + L - 0.05, String(B.nhan_ai ?? "Cảnh minh họa tạo bằng AI"), "nhan-ai"));
        tongAi += L;
      }
      const cap = String(s.cap ?? "").trim();
      const cred = String(s.cred ?? "").trim();
      if (cap || cred) {
        const cuoi = chuThich[chuThich.length - 1];
        if (cuoi && cuoi[2] === cap && cuoi[3] === cred && Math.abs(cuoi[1] - t) < 0.02) cuoi[1] = t + L;
        else chuThich.push([t, t + L, cap, cred]);
      }
      t += L;
    }
  }
  for (const [a, b, cap, cred] of chuThich) {
    const a2 = a + 0.08;
    const b2 = b - 0.04;
    if (b2 - a2 < 0.3) continue;
    if (cap) chu.push(chuClip(tChu, a2, b2, cap, "chu-thich"));
    if (cred) chu.push(chuClip(tChu, a2, b2, cred, "nguon", cap ? undefined : KIEU_CHU["chu-thich"][4]));
  }
  for (const c of (B.chu as J[]) ?? []) chu.push(chuClip(tChu, Number(c.t0), Number(c.t1), String(c.chu), String(c.kieu)));

  const tong = Math.max(...ds.map((c) => Number(c.t1)));
  const am: J[] = [];
  if (typeof B.tieng === "string" && B.tieng) {
    const mid = await mediaId(B.tieng, "audio");
    const D = (await doNguon(B.tieng)).m.duration;
    const L = Math.min(D, tong);
    am.push({ id: uid(), mediaId: mid, trackId: tTieng, startTime: 0, duration: tron(L, 4), inPoint: 0, outPoint: tron(L, 4), effects: [],
      audioEffects: [], transform: bienDoi(null, W, H), volume: 1, keyframes: [], speed: 1 });
  }
  const subStyle: J = { fontFamily: "Inter", fontSize: 44, color: "#FFFFFF", backgroundColor: "rgba(0,0,0,0)", position: "bottom", strokeColor: "#101010",
    strokeWidth: 3, shadowColor: "rgba(0,0,0,0.6)", shadowBlur: 4, shadowOffsetX: 0, shadowOffsetY: 2, safeMargin: 0.06 };
  const subThap: J = { ...subStyle, fontSize: 38, backgroundColor: "rgba(0,0,0,0.44)", strokeWidth: 0, shadowColor: "rgba(0,0,0,0)", shadowBlur: 0,
    shadowOffsetY: 0, safeMargin: 0.012 };
  const subs = ((B.phu_de as J[]) ?? []).map((p) => {
    const giua = (Number(p.t0) + Number(p.t1)) / 2;
    return { id: uid(), text: String(p.chu), startTime: tron(Number(p.t0), 3), endTime: tron(Number(p.t1), 3),
      style: canhBanDo.some(([a, b]) => a <= giua && giua < b) ? subThap : subStyle, language: String(B.ngon_ngu ?? "vi") };
  });
  const track = (id: string, ten: string, kind: string, cl: J[]) => ({ id, name: ten, type: kind, role: "general", mode: "standard", clips: cl,
    transitions: [], locked: false, hidden: false, muted: false, solo: false });
  const project = {
    id: uid(), name: B.ten, createdAt: now, modifiedAt: now,
    settings: { width: W, height: H, frameRate: FPS, sampleRate: 48000, channels: 2 },
    mediaLibrary: { items: [...media.values()] },
    timeline: { tracks: [track(tChu, "Chữ", "text", []), track(tHinh, "Hình", "video", clips), track(tTieng, "Tiếng", "audio", am)],
      subtitles: subs, duration: tron(tong, 3), markers: [] },
    textClips: chu,
  };
  fs.mkdirSync(path.dirname(ra), { recursive: true });
  // ghi tạm rồi đổi tên: thư mục tự xuất chỉ thấy tệp khi đã ghi xong
  const tam = `${ra}.tam`;
  fs.writeFileSync(tam, JSON.stringify({ version: SCHEMA_VERSION, minimumReaderVersion: READER_VERSION, capabilities: [], project }, null, 1), "utf8");
  fs.renameSync(tam, ra);
  for (const k of [...khoaLa].sort()) canhBao.unshift(`khoa chua ho tro (app bo qua): ${k}`);
  return {
    oreel: ra, mp4: "", canh: ds.length, doan_hinh: clips.length, dong_chu: chu.length, chu_thich: chuThich.length, phu_de: subs.length,
    giay: tron(tong, 1), ai_giay: tron(tongAi, 1), ai_phan_tram: Math.round((100 * tongAi) / Math.max(tong, 1)), canh_bao: canhBao,
  };
}

/** Việc "dung": đọc bảng (trong việc hoặc tệp tep_bang), soạn .oreel vào hang-dung để app tự xuất. */
export async function viecDung(v: J): Promise<KetQuaDung> {
  let B = v.bang as J | undefined;
  if (!B && typeof v.tep_bang === "string") B = JSON.parse(fs.readFileSync(v.tep_bang, "utf8").replace(/^\uFEFF/, "")) as J;
  if (!B) throw new Error("việc dung cần \"bang\" (bảng dựng) hoặc \"tep_bang\" (đường dẫn tệp bảng dựng trên máy bàn)");
  const ten = String(B.ten ?? "").replace(/[<>:"/\\|?*]+/g, "_");
  const hd = thuMucHangDung();
  const xuat = v.xuat !== false;
  const ra = typeof v.ra_oreel === "string" && v.ra_oreel ? v.ra_oreel : path.join(xuat ? hd.vao : path.join(path.dirname(khoGoc()), "viec", "xong"), `${ten}.oreel`);
  const kq = await bangDungSangOreel(B, ra);
  kq.mp4 = xuat ? path.join(hd.ra, `${ten}.mp4`) : "";
  return kq;
}
