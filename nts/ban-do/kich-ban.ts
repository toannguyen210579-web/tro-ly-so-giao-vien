// Bộ vẽ bản đồ trận đánh theo kịch bản dữ liệu (JSON): mỗi trận là một tệp, không phải viết mã riêng.
// Mã riêng của Nguyen Toan Studio (NTS Dựng Phim), không thuộc OpenReel.
// Tọa độ "thế giới" tính bằng điểm ảnh của tấm bản đồ (the.W × the.H); máy quay chọn vùng nhìn và độ phóng.

export type Diem = [number, number];
type Ctx = OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D;
type PheId = "a" | "b";

export interface KichBanBanDo {
  id: string;
  ten: string;
  phu: string;
  thoiLuong: number;
  the: { W: number; H: number };
  phe: { a: { ten: string; mau: string }; b: { ten: string; mau: string } };
  ghiChu?: string;
  coIcon?: number;
  nen?: { bien?: string; dat?: string };
  dat?: Diem[][];
  bienGioi?: Diem[][];
  vung?: Array<{ diem: Diem[][]; mau: string; tu: number; den: number; quet?: "trai-phai" | "duoi-len" | "mo" }>;
  nui?: Array<{ diem: Diem[]; buoc?: number; co?: number; rong?: number }>;
  song?: Array<{ diem: Diem[]; rong?: number }>;
  nha?: Array<{ diem: Diem[]; mau?: string; tu?: number; cua?: { canh: number; so: number }; latDa?: boolean; tuong?: boolean }>;
  duong?: Array<{ diem: Diem[]; tu: number; den: number; mau?: string; dut?: boolean; rong?: number }>;
  diem?: Array<{ ten: string; x: number; y: number; tu?: number; den?: number; kieu?: "thanh" | "trai" | "lang"; chu?: "tren" | "duoi" | "trai" | "phai"; co?: number }>;
  muiTen?: Array<{ phe: PheId; diem: Diem[]; tu: number; den: number; rong?: number; mo?: number }>;
  quan?: Array<{
    phe: PheId;
    kieu: "ky-binh" | "bo-binh" | "phao" | "kieu" | "dam-dong" | "thuyen";
    lo: Array<[number, number, number]>;
    tu?: number;
    den?: number;
    ten?: string;
    so?: number;
    tron?: Array<[number, number]>;
    co?: number;
    trongVung?: Diem[][];
  }>;
  noTung?: Array<{ x: number; y: number; tu: number; co?: number }>;
  nhan?: Array<{ chu: string; x: number; y: number; tu: number; den: number; co?: number; mau?: string; nghieng?: number; kieu?: "dia-danh" | "ghi" }>;
  khoanh?: Array<{ x: number; y: number; r: number; tu: number; den: number; chu?: string; mau?: string }>;
  mayQuay: Array<[number, number, number, number]>;
  chuThich: Array<[number, number, string, string]>;
  chuGiai?: Array<{ kieu: "ky-binh" | "bo-binh" | "phao" | "kieu" | "dam-dong" | "thuyen" | "duong" | "mui-ten" | "nha"; phe?: PheId; chu: string }>;
}

export const SW = 1920;
export const SH = 1080;
export const FPS = 30;

const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const sstep = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a || 1e-6), 0, 1);
  return t * t * (3 - 2 * t);
};
const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const fade = (t: number, a: number, b: number, f = 0.5) => Math.min(sstep(a, a + f, t), 1 - sstep(b - f, b, t));
function rng(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const VANG = "#e8be60";
const KEM = "#f4ecd8";

interface Cam { s: number; x: number; y: number }

function camAt(kb: KichBanBanDo, t: number): Cam {
  const K = kb.mayQuay;
  let i = 0;
  while (i < K.length - 2 && t > K[i + 1][0]) i++;
  const a = K[i];
  const b = K[Math.min(i + 1, K.length - 1)];
  const u = b[0] > a[0] ? ease(clamp((t - a[0]) / (b[0] - a[0]), 0, 1)) : 0;
  const s = lerp(a[3], b[3], u);
  let x = lerp(a[1], b[1], u);
  let y = lerp(a[2], b[2], u);
  const hw = SW / 2 / s;
  const hh = SH / 2 / s;
  x = kb.the.W > 2 * hw ? clamp(x, hw, kb.the.W - hw) : kb.the.W / 2;
  y = kb.the.H > 2 * hh ? clamp(y, hh, kb.the.H - hh) : kb.the.H / 2;
  return { s, x, y };
}

// ---------- đường gấp khúc ----------
function doDai(p: Diem[]) {
  const L = [0];
  for (let i = 1; i < p.length; i++) L.push(L[i - 1] + Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]));
  return L;
}
function catDen(p: Diem[], phan: number): Diem[] {
  if (p.length < 2) return p;
  const L = doDai(p);
  const s = L[L.length - 1] * clamp(phan, 0, 1);
  const ra: Diem[] = [p[0]];
  for (let i = 1; i < p.length; i++) {
    if (L[i] <= s) ra.push(p[i]);
    else {
      const u = (s - L[i - 1]) / (L[i] - L[i - 1] || 1);
      ra.push([lerp(p[i - 1][0], p[i][0], u), lerp(p[i - 1][1], p[i][1], u)]);
      break;
    }
  }
  return ra;
}
function viTri(lo: Array<[number, number, number]>, t: number) {
  if (t <= lo[0][0]) {
    const b = lo[Math.min(1, lo.length - 1)];
    return { x: lo[0][1], y: lo[0][2], ang: Math.atan2(b[2] - lo[0][2], b[1] - lo[0][1]), dangDi: false };
  }
  for (let i = 1; i < lo.length; i++) {
    if (t <= lo[i][0]) {
      const a = lo[i - 1];
      const b = lo[i];
      const u = sstep(a[0], b[0], t);
      const dangDi = Math.hypot(b[1] - a[1], b[2] - a[2]) > 1;
      return { x: lerp(a[1], b[1], u), y: lerp(a[2], b[2], u), ang: Math.atan2(b[2] - a[2], b[1] - a[1]), dangDi };
    }
  }
  const n = lo.length;
  const a = lo[Math.max(0, n - 2)];
  const b = lo[n - 1];
  return { x: b[1], y: b[2], ang: Math.atan2(b[2] - a[2], b[1] - a[1]), dangDi: false };
}
function giaTri(k: Array<[number, number]> | undefined, t: number, macDinh: number) {
  if (!k || !k.length) return macDinh;
  if (t <= k[0][0]) return k[0][1];
  for (let i = 1; i < k.length; i++) if (t <= k[i][0]) return lerp(k[i - 1][1], k[i][1], sstep(k[i - 1][0], k[i][0], t));
  return k[k.length - 1][1];
}

// ---------- chữ (tọa độ màn hình) ----------
interface KieuChu { font: string; fill: string; align?: CanvasTextAlign; a?: number; halo?: string; haloW?: number; ls?: number; shadow?: string }
function chu(c: Ctx, s: string, x: number, y: number, o: KieuChu) {
  if ((o.a ?? 1) <= 0) return;
  c.save();
  c.globalAlpha = o.a ?? 1;
  c.font = o.font;
  c.textAlign = o.align ?? "center";
  c.textBaseline = "middle";
  if (o.ls) (c as CanvasRenderingContext2D).letterSpacing = `${o.ls}px`;
  if (o.shadow) {
    c.shadowColor = o.shadow;
    c.shadowBlur = 8;
  }
  if (o.halo) {
    c.lineJoin = "round";
    c.strokeStyle = o.halo;
    c.lineWidth = o.haloW ?? 5;
    c.strokeText(s, x, y);
  }
  c.fillStyle = o.fill;
  c.fillText(s, x, y);
  c.restore();
}

// ---------- vân giấy ----------
let vanGiay: CanvasPattern | null = null;
let ctxVan: Ctx | null = null;
function taoVan(c: Ctx) {
  const n = 256;
  const oc = new OffscreenCanvas(n, n);
  const p = oc.getContext("2d");
  if (!p) return;
  const R = rng(7);
  for (let i = 0; i < 900; i++) {
    p.fillStyle = `rgba(${90 + R() * 40},${70 + R() * 30},${40},${0.03 + R() * 0.06})`;
    p.beginPath();
    p.arc(R() * n, R() * n, 0.6 + R() * 2.2, 0, 6.29);
    p.fill();
  }
  for (let i = 0; i < 14; i++) {
    p.strokeStyle = "rgba(110,85,50,0.06)";
    p.lineWidth = 1;
    p.beginPath();
    const y = R() * n;
    p.moveTo(0, y);
    p.bezierCurveTo(n * 0.3, y + 8 * (R() - 0.5), n * 0.6, y + 8 * (R() - 0.5), n, y);
    p.stroke();
  }
  vanGiay = c.createPattern(oc, "repeat");
  ctxVan = c;
}

function veDa(c: Ctx, vong: Diem[][]) {
  c.beginPath();
  for (const v of vong) {
    if (!v.length) continue;
    c.moveTo(v[0][0], v[0][1]);
    for (let i = 1; i < v.length; i++) c.lineTo(v[i][0], v[i][1]);
    c.closePath();
  }
}
function veDuong(c: Ctx, p: Diem[]) {
  c.beginPath();
  if (!p.length) return;
  c.moveTo(p[0][0], p[0][1]);
  for (let i = 1; i < p.length; i++) c.lineTo(p[i][0], p[i][1]);
}

// ---------- ký hiệu ----------
function kyHieu(c: Ctx, kieu: string, mau: string, a: number, goc = 0) {
  c.save();
  c.globalAlpha *= a;
  if (kieu === "kieu") {
    c.rotate(goc);
    c.fillStyle = "#5a3a1a";
    c.fillRect(-26, -12, 52, 3);
    c.fillRect(-26, 9, 52, 3);
    c.fillStyle = "#e3b53f";
    c.strokeStyle = "#6b4a12";
    c.lineWidth = 2;
    c.beginPath();
    c.roundRect(-13, -10, 26, 20, 3);
    c.fill();
    c.stroke();
    c.fillStyle = "#c62f22";
    c.beginPath();
    c.moveTo(-15, -10);
    c.lineTo(0, -19);
    c.lineTo(15, -10);
    c.closePath();
    c.fill();
  } else if (kieu === "thuyen") {
    c.rotate(goc);
    c.fillStyle = mau;
    c.strokeStyle = "#f6efdd";
    c.lineWidth = 2;
    c.beginPath();
    c.moveTo(-22, -7);
    c.lineTo(16, -7);
    c.lineTo(24, 0);
    c.lineTo(16, 7);
    c.lineTo(-22, 7);
    c.closePath();
    c.fill();
    c.stroke();
  } else {
    // ký hiệu kiểu bản đồ quân sự: khung chữ nhật, bên trong là dấu loại quân
    c.fillStyle = mau;
    c.strokeStyle = "#f6efdd";
    c.lineWidth = 2.4;
    c.beginPath();
    c.roundRect(-20, -13, 40, 26, 3);
    c.fill();
    c.stroke();
    c.strokeStyle = "#f6efdd";
    c.lineWidth = 2.2;
    c.beginPath();
    if (kieu === "ky-binh") {
      c.moveTo(-18, 11);
      c.lineTo(18, -11);
    } else if (kieu === "bo-binh") {
      c.moveTo(-18, 11);
      c.lineTo(18, -11);
      c.moveTo(-18, -11);
      c.lineTo(18, 11);
    } else if (kieu === "phao") {
      c.arc(0, 0, 5.5, 0, 6.29);
    }
    c.stroke();
    if (kieu === "phao") {
      c.fillStyle = "#f6efdd";
      c.beginPath();
      c.arc(0, 0, 3, 0, 6.29);
      c.fill();
    }
  }
  c.restore();
}

function veMuiTen(c: Ctx, pts: Diem[], phan: number, w: number, mau: string, a: number) {
  if (phan <= 0 || pts.length < 2 || a <= 0) return;
  const p = catDen(pts, phan);
  if (p.length < 2) return;
  const L = doDai(p);
  const tong = L[L.length - 1];
  const dau = Math.min(w * 2.6, tong * 0.45);
  const trai: Diem[] = [];
  const phai: Diem[] = [];
  let cuoi = p.length - 1;
  while (cuoi > 1 && L[cuoi - 1] > tong - dau) cuoi--;
  for (let i = 0; i <= cuoi; i++) {
    const a0 = p[Math.max(0, i - 1)];
    const b0 = p[Math.min(p.length - 1, i + 1)];
    let dx = b0[0] - a0[0];
    let dy = b0[1] - a0[1];
    const l = Math.hypot(dx, dy) || 1;
    dx /= l;
    dy /= l;
    const u = L[i] / tong;
    const ww = w * (0.55 + 0.45 * u);
    let q = p[i];
    if (i === cuoi && L[i] > tong - dau) {
      const v = (tong - dau - L[i - 1]) / (L[i] - L[i - 1] || 1);
      q = [lerp(p[i - 1][0], p[i][0], v), lerp(p[i - 1][1], p[i][1], v)];
    }
    trai.push([q[0] - dy * ww, q[1] + dx * ww]);
    phai.push([q[0] + dy * ww, q[1] - dx * ww]);
  }
  const tip = p[p.length - 1];
  const bas = trai.length ? [(trai[trai.length - 1][0] + phai[phai.length - 1][0]) / 2, (trai[trai.length - 1][1] + phai[phai.length - 1][1]) / 2] : tip;
  let dx = tip[0] - bas[0];
  let dy = tip[1] - bas[1];
  const l = Math.hypot(dx, dy) || 1;
  dx /= l;
  dy /= l;
  c.save();
  c.globalAlpha *= a;
  c.beginPath();
  c.moveTo(trai[0][0], trai[0][1]);
  for (const q of trai) c.lineTo(q[0], q[1]);
  c.lineTo(bas[0] - dy * w * 1.7, bas[1] + dx * w * 1.7);
  c.lineTo(tip[0], tip[1]);
  c.lineTo(bas[0] + dy * w * 1.7, bas[1] - dx * w * 1.7);
  for (let i = phai.length - 1; i >= 0; i--) c.lineTo(phai[i][0], phai[i][1]);
  c.closePath();
  c.fillStyle = mau;
  c.shadowColor = "rgba(0,0,0,0.35)";
  c.shadowBlur = 10;
  c.fill();
  c.shadowBlur = 0;
  c.strokeStyle = "rgba(255,245,225,0.85)";
  c.lineWidth = 2.5;
  c.stroke();
  c.restore();
}

// ---------- khung hình ----------
export function veKichBan(c: Ctx, kb: KichBanBanDo, t: number) {
  if (ctxVan !== c) taoVan(c);
  const cam = camAt(kb, t);
  const s = cam.s;
  const ic = kb.coIcon ?? 1;
  const the = () => c.setTransform(s, 0, 0, s, SW / 2 - cam.x * s, SH / 2 - cam.y * s);
  const manHinh = () => c.setTransform(1, 0, 0, 1, 0, 0);
  const W2S = (x: number, y: number): Diem => [(x - cam.x) * s + SW / 2, (y - cam.y) * s + SH / 2];

  manHinh();
  c.globalAlpha = 1;
  c.fillStyle = kb.nen?.bien ?? "#9fc3c4";
  c.fillRect(0, 0, SW, SH);
  the();
  // biển: đường nước ven bờ kiểu bản đồ cổ
  if (kb.dat?.length) {
    c.save();
    c.lineJoin = "round";
    for (const [k, al] of [[26, 0.1], [14, 0.16], [6, 0.24]] as const) {
      veDa(c, kb.dat);
      c.strokeStyle = `rgba(40,80,90,${al})`;
      c.lineWidth = k / s;
      c.stroke();
    }
    veDa(c, kb.dat);
    c.fillStyle = kb.nen?.dat ?? "#e9dcb8";
    c.fill("evenodd");
    if (vanGiay) {
      c.fillStyle = vanGiay;
      c.fill("evenodd");
    }
    c.strokeStyle = "rgba(90,70,40,0.75)";
    c.lineWidth = 1.6 / s;
    c.stroke();
    c.restore();
  } else {
    c.fillStyle = kb.nen?.dat ?? "#e9dcb8";
    c.fillRect(0, 0, kb.the.W, kb.the.H);
    if (vanGiay) {
      c.fillStyle = vanGiay;
      c.fillRect(0, 0, kb.the.W, kb.the.H);
    }
  }
  // vùng lãnh thổ tô dần
  for (const v of kb.vung ?? []) {
    const p = sstep(v.tu, v.den, t);
    if (p <= 0) continue;
    c.save();
    if (v.quet === "mo") c.globalAlpha = p;
    else {
      c.beginPath();
      if (v.quet === "duoi-len") c.rect(-10, kb.the.H * (1 - p) - 10, kb.the.W + 20, kb.the.H + 20);
      else c.rect(-10, -10, kb.the.W * p + 10, kb.the.H + 20);
      c.clip();
    }
    veDa(c, v.diem);
    c.fillStyle = v.mau;
    c.fill("evenodd");
    c.strokeStyle = v.mau.replace(/[\d.]+\)$/, "0.95)");
    c.lineWidth = 2.2 / s;
    c.stroke();
    c.restore();
  }
  // biên giới ngày nay
  if (kb.bienGioi?.length) {
    c.save();
    c.setLineDash([7 / s, 5 / s]);
    c.strokeStyle = "rgba(90,70,40,0.45)";
    c.lineWidth = 1.3 / s;
    for (const b of kb.bienGioi) {
      veDuong(c, b);
      c.stroke();
    }
    c.restore();
  }
  // núi: ký hiệu răng cưa dọc sống núi
  for (const n of kb.nui ?? []) {
    const L = doDai(n.diem);
    const buoc = n.buoc ?? 22;
    const co = n.co ?? 12;
    for (let d = 0; d < L[L.length - 1]; d += buoc) {
      let i = 1;
      while (i < L.length - 1 && L[i] < d) i++;
      const u = (d - L[i - 1]) / (L[i] - L[i - 1] || 1);
      const R = rng(Math.round(d * 13) + 7);
      const ax = n.diem[i][0] - n.diem[i - 1][0];
      const ay = n.diem[i][1] - n.diem[i - 1][1];
      const al = Math.hypot(ax, ay) || 1;
      const lech = ((n.rong ?? co * 2) * (R() * 2 - 1));
      const x = lerp(n.diem[i - 1][0], n.diem[i][0], u) - (ay / al) * lech + (R() - 0.5) * co;
      const y = lerp(n.diem[i - 1][1], n.diem[i][1], u) + (ax / al) * lech + (R() - 0.5) * co;
      const h = co * (0.7 + 0.7 * R());
      c.beginPath();
      c.moveTo(x - h * 0.8, y + h * 0.35);
      c.lineTo(x, y - h * 0.65);
      c.lineTo(x + h * 0.8, y + h * 0.35);
      c.fillStyle = "rgba(150,120,80,0.55)";
      c.fill();
      c.beginPath();
      c.moveTo(x - h * 0.8, y + h * 0.35);
      c.lineTo(x, y - h * 0.65);
      c.lineTo(x + h * 0.15, y + h * 0.35);
      c.fillStyle = "rgba(110,85,55,0.55)";
      c.fill();
    }
  }
  // sông
  c.save();
  c.lineCap = "round";
  c.lineJoin = "round";
  for (const r of kb.song ?? []) {
    veDuong(c, r.diem);
    c.strokeStyle = "#6f9fb0";
    c.lineWidth = (r.rong ?? 2.4) / s;
    c.stroke();
  }
  c.restore();
  // nhà, tường (sơ đồ)
  for (const h of kb.nha ?? []) {
    const a = h.tu === undefined ? 1 : sstep(h.tu, h.tu + 0.6, t);
    if (a <= 0) continue;
    c.save();
    c.globalAlpha = a;
    veDa(c, [h.diem]);
    c.fillStyle = h.mau ?? "#b79a6e";
    c.shadowColor = "rgba(40,30,15,0.35)";
    c.shadowBlur = 8;
    c.shadowOffsetY = 4;
    c.fill();
    c.shadowBlur = 0;
    c.shadowOffsetY = 0;
    if (h.latDa) {
      c.save();
      veDa(c, [h.diem]);
      c.clip();
      c.strokeStyle = "rgba(120,95,60,0.22)";
      c.lineWidth = 1.2 / s;
      const xs = h.diem.map((q) => q[0]);
      const ys = h.diem.map((q) => q[1]);
      for (let y = Math.min(...ys); y < Math.max(...ys); y += 36) {
        c.beginPath();
        c.moveTo(Math.min(...xs), y);
        c.lineTo(Math.max(...xs), y);
        c.stroke();
        for (let x = Math.min(...xs) + ((y / 36) % 2) * 30; x < Math.max(...xs); x += 60) {
          c.beginPath();
          c.moveTo(x, y);
          c.lineTo(x, y + 36);
          c.stroke();
        }
      }
      c.restore();
    }
    c.strokeStyle = "rgba(70,50,25,0.9)";
    c.lineWidth = (h.tuong ? 9 : 2) / s;
    c.stroke();
    if (h.cua) {
      const p0 = h.diem[h.cua.canh];
      const p1 = h.diem[(h.cua.canh + 1) % h.diem.length];
      c.fillStyle = "rgba(45,32,18,0.9)";
      for (let k = 0; k < h.cua.so; k++) {
        const u = (k + 0.5) / h.cua.so;
        const x = lerp(p0[0], p1[0], u);
        const y = lerp(p0[1], p1[1], u);
        const goc = Math.atan2(p1[1] - p0[1], p1[0] - p0[0]);
        c.save();
        c.translate(x, y);
        c.rotate(goc);
        c.fillRect(-11, -9, 22, 18);
        c.restore();
      }
    }
    c.restore();
  }
  // đường hành quân vẽ dần
  for (const d of kb.duong ?? []) {
    const p = sstep(d.tu, d.den, t);
    if (p <= 0) continue;
    const phan = catDen(d.diem, p);
    c.save();
    c.lineCap = "round";
    c.lineJoin = "round";
    veDuong(c, phan);
    c.strokeStyle = "rgba(255,248,230,0.9)";
    c.lineWidth = ((d.rong ?? 4) + 3) / s;
    c.stroke();
    if (d.dut !== false) c.setLineDash([12 / s, 8 / s]);
    veDuong(c, phan);
    c.strokeStyle = d.mau ?? "#b5261b";
    c.lineWidth = (d.rong ?? 4) / s;
    c.stroke();
    c.setLineDash([]);
    if (p < 1) {
      const q = phan[phan.length - 1];
      c.beginPath();
      c.arc(q[0], q[1], 7 / s, 0, 6.29);
      c.fillStyle = d.mau ?? "#b5261b";
      c.fill();
      c.strokeStyle = "#fff8e6";
      c.lineWidth = 2 / s;
      c.stroke();
    }
    c.restore();
  }
  // mũi tên tấn công
  for (const m of kb.muiTen ?? []) {
    const p = sstep(m.tu, m.den, t);
    const a = m.mo === undefined ? 1 : 1 - sstep(m.mo, m.mo + 0.8, t);
    veMuiTen(c, m.diem, p, (m.rong ?? 14) * ic, kb.phe[m.phe].mau, 0.92 * a);
  }
  // quân
  for (const [qi, q] of (kb.quan ?? []).entries()) {
    const a = q.tu === undefined && q.den === undefined ? 1 : fade(t, q.tu ?? -1, q.den ?? kb.thoiLuong + 1, 0.6);
    if (a <= 0) continue;
    const vt = viTri(q.lo, t);
    const mau = kb.phe[q.phe].mau;
    const co = (q.co ?? 1) * ic;
    if (q.kieu === "dam-dong") {
      const R = rng(1000 + qi);
      const r = giaTri(q.tron, t, 60) * co;
      const so = q.so ?? 120;
      c.save();
      if (q.trongVung?.length) {
        veDa(c, q.trongVung);
        c.clip();
      }
      c.globalAlpha = a;
      c.fillStyle = mau;
      for (let i = 0; i < so; i++) {
        const goc = R() * 6.283;
        const kc = Math.sqrt(R()) * r;
        const lac = Math.sin(t * 2.1 + i) * 1.2;
        c.beginPath();
        c.arc(vt.x + Math.cos(goc) * kc + lac, vt.y + Math.sin(goc) * kc, 3.2 * co, 0, 6.29);
        c.fill();
      }
      c.restore();
      continue;
    }
    c.save();
    c.translate(vt.x, vt.y);
    c.scale(co, co);
    kyHieu(c, q.kieu, mau, a, q.kieu === "kieu" || q.kieu === "thuyen" ? vt.ang : 0);
    c.restore();
  }
  // nổ (pháo)
  for (const n of kb.noTung ?? []) {
    const u = t - n.tu;
    if (u < 0 || u > 3) continue;
    const co = (n.co ?? 1) * ic;
    c.save();
    const sang = Math.max(0, 1 - u / 0.35);
    if (sang > 0) {
      const g = c.createRadialGradient(n.x, n.y, 0, n.x, n.y, 60 * co);
      g.addColorStop(0, `rgba(255,240,180,${0.95 * sang})`);
      g.addColorStop(1, "rgba(255,160,60,0)");
      c.fillStyle = g;
      c.beginPath();
      c.arc(n.x, n.y, 60 * co, 0, 6.29);
      c.fill();
    }
    const R = rng(Math.round(n.x + n.y));
    for (let i = 0; i < 9; i++) {
      const goc = R() * 6.283;
      const d = (12 + 40 * R()) * Math.min(1, u / 1.2) * co;
      const rr = (10 + 16 * R()) * (0.5 + u / 2) * co;
      c.globalAlpha = 0.45 * (1 - u / 3);
      c.fillStyle = "#d8d2c4";
      c.beginPath();
      c.arc(n.x + Math.cos(goc) * d, n.y + Math.sin(goc) * d - u * 10 * co, rr, 0, 6.29);
      c.fill();
    }
    c.restore();
  }
  // khoanh nổi bật
  for (const k of kb.khoanh ?? []) {
    const a = fade(t, k.tu, k.den, 0.5);
    if (a <= 0) continue;
    c.save();
    c.globalAlpha = a;
    c.strokeStyle = k.mau ?? "#ff6b57";
    c.lineWidth = 3 / s;
    c.setLineDash([8 / s, 6 / s]);
    c.beginPath();
    c.arc(k.x, k.y, k.r, 0, 6.29);
    c.stroke();
    c.restore();
  }

  // ---------- chữ trên bản đồ (màn hình) ----------
  manHinh();
  for (const d of kb.diem ?? []) {
    const a = d.tu === undefined ? 1 : fade(t, d.tu, d.den ?? kb.thoiLuong + 1, 0.5);
    if (a <= 0) continue;
    const [X, Y] = W2S(d.x, d.y);
    c.save();
    c.globalAlpha = a;
    if (d.kieu === "trai") {
      c.fillStyle = kb.phe.b.mau;
      for (const [dx, dy] of [[-8, 4], [0, -4], [8, 4]]) {
        c.beginPath();
        c.moveTo(X + dx - 7, Y + dy + 6);
        c.lineTo(X + dx, Y + dy - 6);
        c.lineTo(X + dx + 7, Y + dy + 6);
        c.closePath();
        c.fill();
      }
    } else {
      c.beginPath();
      c.arc(X, Y, d.kieu === "lang" ? 5 : 8, 0, 6.29);
      c.fillStyle = "#2d2518";
      c.fill();
      c.strokeStyle = "#fff8e6";
      c.lineWidth = 2.5;
      c.stroke();
    }
    c.restore();
    const co = d.co ?? 24;
    const huong = d.chu ?? "phai";
    const [dx, dy, al]: [number, number, CanvasTextAlign] =
      huong === "trai" ? [-16, 0, "right"] : huong === "tren" ? [0, -co, "center"] : huong === "duoi" ? [0, co, "center"] : [16, 0, "left"];
    chu(c, d.ten, X + dx, Y + dy, { font: `700 ${co}px Mont`, fill: "#2d2518", align: al, a, halo: "rgba(250,244,228,0.92)", haloW: 6 });
  }
  for (const n of kb.nhan ?? []) {
    const a = fade(t, n.tu, n.den, 0.5);
    if (a <= 0) continue;
    const [X, Y] = W2S(n.x, n.y);
    c.save();
    c.translate(X, Y);
    c.rotate(n.nghieng ?? 0);
    if (n.kieu === "dia-danh") {
      chu(c, n.chu, 0, 0, { font: `italic 600 ${n.co ?? 30}px Lora`, fill: n.mau ?? "rgba(70,52,30,0.85)", a, ls: 3 });
    } else {
      chu(c, n.chu, 0, 0, { font: `700 ${n.co ?? 22}px Mont`, fill: n.mau ?? "#fff6e6", a, halo: "rgba(30,24,16,0.85)", haloW: 6 });
    }
    c.restore();
  }
  for (const k of kb.khoanh ?? []) {
    if (!k.chu) continue;
    const a = fade(t, k.tu, k.den, 0.5);
    if (a <= 0) continue;
    const [X, Y] = W2S(k.x, k.y);
    chu(c, k.chu, X, Y - k.r * s - 24, { font: "700 24px Mont", fill: "#fff6e6", a, halo: "rgba(150,30,20,0.9)", haloW: 7 });
  }

  // ---------- giao diện ----------
  const vg = c.createRadialGradient(SW / 2, SH / 2, SH * 0.42, SW / 2, SH / 2, SH * 1.05);
  vg.addColorStop(0, "rgba(0,0,0,0)");
  vg.addColorStop(1, "rgba(10,8,5,0.42)");
  c.fillStyle = vg;
  c.fillRect(0, 0, SW, SH);
  const ta = sstep(0.2, 1.0, t);
  c.save();
  c.globalAlpha = ta;
  c.font = "700 46px Lora";
  const wTen = Math.max(560, c.measureText(kb.ten).width + kb.ten.length * 3 + 100);
  c.font = "500 22px Mont";
  const wKhung = Math.max(wTen, c.measureText(kb.phu).width + 90);
  c.fillStyle = "rgba(18,16,12,0.72)";
  c.beginPath();
  c.roundRect(48, 44, wKhung, 128, 10);
  c.fill();
  c.strokeStyle = "rgba(232,190,96,0.85)";
  c.lineWidth = 2;
  c.stroke();
  c.fillStyle = VANG;
  c.fillRect(70, 68, 6, 80);
  c.restore();
  chu(c, kb.ten, 96, 96, { font: "700 46px Lora", ls: 3, fill: "#f3e4bf", align: "left", a: ta });
  chu(c, kb.phu, 98, 142, { font: "500 22px Mont", fill: "#e4dccb", align: "left", a: ta });
  const nhanGhi = kb.ghiChu ?? "SƠ ĐỒ MINH HỌA";
  c.save();
  c.globalAlpha = ta;
  c.font = "700 21px Mont";
  const wg = c.measureText(nhanGhi).width + nhanGhi.length * 2 + 60;
  c.fillStyle = "rgba(18,16,12,0.65)";
  c.beginPath();
  c.roundRect(SW - wg - 48, 48, wg, 44, 8);
  c.fill();
  c.strokeStyle = "rgba(232,190,96,0.9)";
  c.lineWidth = 2;
  c.stroke();
  c.restore();
  chu(c, nhanGhi, SW - 48 - wg / 2, 71, { font: "700 21px Mont", ls: 2, fill: VANG, a: ta });
  // chú giải
  const cg = kb.chuGiai ?? [];
  const la = sstep(1.0, 1.8, t);
  if (cg.length && la > 0) {
    const h = 38 + cg.length * 44;
    c.font = "600 21px Mont";
    const wcg = Math.max(300, ...cg.map((g) => c.measureText(g.chu).width + 130));
    const X0 = SW - 48 - wcg;
    const Y0 = SH - h - 44;
    c.save();
    c.globalAlpha = la;
    c.fillStyle = "rgba(18,16,12,0.72)";
    c.beginPath();
    c.roundRect(X0, Y0, wcg, h, 10);
    c.fill();
    c.strokeStyle = "rgba(232,190,96,0.7)";
    c.lineWidth = 1.6;
    c.stroke();
    c.restore();
    cg.forEach((g, i) => {
      const y = Y0 + 40 + i * 44;
      const x = X0 + 44;
      const mau = g.kieu === "duong" ? (kb.duong?.[0]?.mau ?? "#b5261b") : g.phe ? kb.phe[g.phe].mau : "#b5261b";
      c.save();
      c.globalAlpha = la;
      c.translate(x, y);
      if (g.kieu === "duong") {
        c.setLineDash([10, 7]);
        c.strokeStyle = mau;
        c.lineWidth = 4;
        c.beginPath();
        c.moveTo(-22, 0);
        c.lineTo(22, 0);
        c.stroke();
      } else if (g.kieu === "mui-ten") {
        c.setTransform(1, 0, 0, 1, 0, 0);
        veMuiTen(c, [[x - 24, y + 2], [x + 24, y - 2]], 1, 7, mau, la);
      } else if (g.kieu === "nha") {
        c.fillStyle = "#b79a6e";
        c.strokeStyle = "rgba(70,50,25,0.9)";
        c.lineWidth = 2;
        c.fillRect(-22, -9, 44, 18);
        c.strokeRect(-22, -9, 44, 18);
      } else if (g.kieu === "dam-dong") {
        c.fillStyle = mau;
        const R = rng(5);
        for (let k = 0; k < 14; k++) {
          c.beginPath();
          c.arc(-18 + R() * 36, -9 + R() * 18, 2.6, 0, 6.29);
          c.fill();
        }
      } else {
        c.scale(0.85, 0.85);
        kyHieu(c, g.kieu, mau, 1);
      }
      c.restore();
      chu(c, g.chu, X0 + 92, y + 1, { font: "600 21px Mont", fill: KEM, align: "left", a: la });
    });
  }
  // chú thích dưới
  for (const [a0, b0, l1, l2] of kb.chuThich) {
    const al = fade(t, a0, b0, 0.5);
    if (al <= 0) continue;
    const x = 78;
    const y = SH - 160;
    const dy = (1 - sstep(a0, a0 + 0.5, t)) * 18;
    c.save();
    c.globalAlpha = al;
    c.font = "700 44px Mont";
    const w1 = c.measureText(l1).width;
    c.font = "500 29px Mont";
    const w2 = c.measureText(l2).width;
    const g = c.createLinearGradient(x - 40, 0, x + Math.max(w1, w2) + 120, 0);
    g.addColorStop(0, "rgba(12,10,8,0.78)");
    g.addColorStop(0.8, "rgba(12,10,8,0.55)");
    g.addColorStop(1, "rgba(12,10,8,0)");
    c.fillStyle = g;
    c.fillRect(x - 40, y - 48 + dy, Math.max(w1, w2) + 160, 132);
    c.fillStyle = VANG;
    c.fillRect(x - 22, y - 30 + dy, 6, 96);
    c.restore();
    chu(c, l1, x, y + dy, { font: "700 44px Mont", fill: "#ffffff", align: "left", a: al, shadow: "rgba(0,0,0,0.6)" });
    chu(c, l2, x + 2, y + 52 + dy, { font: "500 29px Mont", fill: "#ece6d8", align: "left", a: al, shadow: "rgba(0,0,0,0.6)" });
  }
  const vao = 1 - sstep(0, 0.6, t);
  const ra = sstep(kb.thoiLuong - 0.6, kb.thoiLuong, t);
  if (vao + ra > 0) {
    c.fillStyle = `rgba(0,0,0,${Math.max(vao, ra)})`;
    c.fillRect(0, 0, SW, SH);
  }
}

let phongDaNap: Promise<void> | null = null;
/** Nạp phông Montserrat, Lora (SIL OFL) từ `${base}fonts/` một lần. */
export function napPhong(base: string): Promise<void> {
  if (!phongDaNap) {
    phongDaNap = (async () => {
      const ds: Array<[string, string, FontFaceDescriptors]> = [
        ["Mont", "Montserrat.ttf", { weight: "100 900" }],
        ["Lora", "Lora.ttf", { weight: "400 700" }],
        ["LoraI", "LoraItalic.ttf", { weight: "400 700", style: "italic" }],
        ["Lora", "LoraItalic.ttf", { weight: "400 700", style: "italic" }],
      ];
      for (const [ten, tep, mo] of ds) {
        const f = new FontFace(ten, `url(${base}fonts/${tep})`, mo);
        await f.load();
        document.fonts.add(f);
      }
    })();
    phongDaNap.catch(() => {
      phongDaNap = null;
    });
  }
  return phongDaNap;
}

/** Kiểm tra sơ bộ một tệp kịch bản người dùng mở từ máy. */
export function kiemKichBan(x: unknown): KichBanBanDo {
  const k = x as Partial<KichBanBanDo>;
  if (!k || typeof k !== "object") throw new Error("Tệp không phải kịch bản bản đồ.");
  if (!k.the || !k.mayQuay?.length || !k.chuThich || !k.phe || typeof k.thoiLuong !== "number") {
    throw new Error("Tệp kịch bản thiếu mục: the, mayQuay, chuThich, phe hoặc thoiLuong.");
  }
  return { id: k.id ?? "tu-tep", ten: k.ten ?? "", phu: k.phu ?? "", ...k } as KichBanBanDo;
}
