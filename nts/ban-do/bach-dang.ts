// @ts-nocheck
// Bản đồ động trận Bạch Đằng 1288 — mẫu đầu tiên của mô-đun Bản đồ trận đánh.
// Mã riêng của Nguyen Toan Studio (NTS Dựng Phim). Chuyển từ trang map.html dựng clip ngày 6/12/2026;
// kiểm kiểu được tắt cho tệp này vì mã vẽ viết theo kiểu JavaScript.

const SW = 1920, SH = 1080, FPS = 30, DUR = 30;
let ctx;
let OPT;

// ---------- tiện ích ----------
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const lerp = (a, b, t) => a + (b - a) * t;
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const ease = t => t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
function rng(seed) { return function () { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const fade = (t, a, b, f = 0.5) => Math.min(sstep(a, a + f, t), 1 - sstep(b - f, b, t));

let G, LAND, MUD, WTEX;
const C = {
  water: '#2b6271', waterDeep: '#1f4c59', waterHi: '#cfe6e2', mud: '#9a875f', mudDark: '#7d6c4b',
  yuan: '#24324f', yuanRim: '#f1ead6', viet: '#c2372b', vietRim: '#fff3dc', gold: '#e8be60', cream: '#f4ecd8', ink: '#1b1a17'
};

// ---------- hình học sông ----------
function prep(r) {
  const p = r.pts, n = p.length, nx = [], ny = [];
  for (let i = 0; i < n; i++) {
    const a = p[Math.max(0, i - 1)], b = p[Math.min(n - 1, i + 1)];
    let dx = b[0] - a[0], dy = b[1] - a[1]; const L = Math.hypot(dx, dy) || 1; dx /= L; dy /= L;
    nx.push(-dy); ny.push(dx);
  }
  r.nx = nx; r.ny = ny; return r;
}
function bankPath(r, kl, kr, i0 = 0, i1 = null, fresh = true) {
  const p = r.pts; i1 = i1 ?? p.length - 1;
  if (fresh) ctx.beginPath();
  for (let i = i0; i <= i1; i++) { const x = p[i][0] + r.nx[i] * r.wl[i] * kl, y = p[i][1] + r.ny[i] * r.wl[i] * kl; i === i0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y); }
  for (let i = i1; i >= i0; i--) ctx.lineTo(p[i][0] - r.nx[i] * r.wr[i] * kr, p[i][1] - r.ny[i] * r.wr[i] * kr);
  ctx.closePath();
}
function sidePath(r, k, side, i0 = 0) { // một bờ, để vẽ đường nước ven bờ
  const p = r.pts; ctx.beginPath();
  for (let i = i0; i < p.length; i++) {
    const w = (side > 0 ? r.wl[i] : r.wr[i]) * k * side;
    const x = p[i][0] + r.nx[i] * w, y = p[i][1] + r.ny[i] * w; i > i0 ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
  }
}
function seaPath(shift) {
  const c = G.coast; ctx.beginPath();
  c.forEach((q, i) => { const x = q[0] + shift * 0.62, y = q[1] + shift * 0.78; i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); });
  ctx.lineTo(4400, 2600); ctx.lineTo(2400, 2600); ctx.closePath();
}
function atS(r, s) { // điểm và hướng trên đường giữa sông theo độ dài
  const i = clamp(s / 6, 0, r.pts.length - 1.001), i0 = Math.floor(i), u = i - i0;
  const a = r.pts[i0], b = r.pts[i0 + 1];
  return { x: lerp(a[0], b[0], u), y: lerp(a[1], b[1], u), ang: Math.atan2(b[1] - a[1], b[0] - a[0]), nx: r.nx[i0], ny: r.ny[i0], wl: r.wl[i0], wr: r.wr[i0] };
}

// ---------- thủy triều ----------
const tide = t => 1 - 0.42 * sstep(13.0, 18.2, t);      // hệ số bề rộng mặt nước
const low = t => sstep(13.0, 18.2, t);                   // 0 = nước lớn, 1 = nước ròng

// ---------- máy quay ----------
const KEYS = [[0, 1920, 1080, 0.5], [5.6, 1920, 1080, 0.5], [9.6, 2010, 975, 0.8], [13.5, 2040, 990, 0.84], [19, 2080, 1005, 0.9], [24.4, 2080, 1005, 0.9], [28.6, 2000, 1060, 0.64], [30, 2000, 1060, 0.64]];
function cam(t) {
  let i = 0; while (i < KEYS.length - 2 && t > KEYS[i + 1][0]) i++;
  const a = KEYS[i], b = KEYS[i + 1], u = ease(clamp((t - a[0]) / (b[0] - a[0]), 0, 1));
  let s = lerp(a[3], b[3], u), x = lerp(a[1], b[1], u), y = lerp(a[2], b[2], u);
  const hw = SW / 2 / s, hh = SH / 2 / s;
  x = clamp(x, hw, 3840 - hw); y = clamp(y, hh, 2160 - hh);
  return { s, x, y };
}
let CAM;
const W2S = (x, y) => [(x - CAM.x) * CAM.s + SW / 2, (y - CAM.y) * CAM.s + SH / 2];
function worldT() { ctx.setTransform(CAM.s, 0, 0, CAM.s, SW / 2 - CAM.x * CAM.s, SH / 2 - CAM.y * CAM.s); }
function screenT() { ctx.setTransform(1, 0, 0, 1, 0, 0); }

// ---------- bãi cọc ----------
const FIELDS = [
  { name: 'Bãi cọc Yên Giang', s0: 2080, s1: 2250, side: 1, cover: [0.15, 1.0], lab: [-170, 215] },
  { name: 'Bãi cọc Đồng Vạn Muối', s0: 2400, s1: 2560, side: 1, cover: [0.05, 1.0], lab: [210, -175] },
  { name: 'Bãi cọc Đồng Má Ngựa', s0: 2770, s1: 2940, side: 1, cover: [-0.2, 1.0], lab: [250, -110] },
];
const STAKES = [];
function buildStakes() {
  const R = rng(1288);
  for (const f of FIELDS) {
    for (let s = f.s0; s < f.s1; s += 7 + R() * 4) {
      const q = atS(G.main, s);
      // cọc trải từ giữa lòng sông về phía bờ trái (bờ Quảng Yên, Hà Nam)
      for (let v = f.cover[0]; v < f.cover[1]; v += 0.07 + R() * 0.06) {
        const w = v >= 0 ? q.wl * v : q.wr * v; const jit = (R() - 0.5) * 6;
        STAKES.push({ x: q.x + q.nx * (w + jit), y: q.y + q.ny * (w + jit), ang: q.ang + Math.PI + (R() - 0.5) * 0.35, len: 9 + R() * 4, v, f });
      }
    }
  }
}

// ---------- hạm đội Nguyên ----------
const SHIPS = [];
function buildShips() {
  const R = rng(42);
  for (let row = 0; row < 9; row++) for (let c = 0; c < 3; c++) {
    if (row === 8 && c === 2) continue;
    SHIPS.push({ row, flag: row === 4 && c === 1, lane: (c - 1) * 0.42 + (R() - 0.5) * 0.12 + (row % 2 ? 0.1 : -0.06), s0: -row * 98 - R() * 26 + 900, spin: (R() - 0.5) * 1.0, ph: R() * 6.28, sink: R() < 0.55 && !(row === 4 && c === 1), sinkAt: 22.2 + R() * 4.2, id: SHIPS.length });
  }
}
const D = t => 121 * t;                       // quãng đường đã đi (điểm ảnh thế giới)
const STOP_T = 16.9;                          // lúc nước ròng làm thuyền mắc cọc
function shipState(sh, t) {
  const tt = Math.min(t, STOP_T + sh.row * 0.07);
  let s = sh.s0 + D(tt) + (t > tt ? 18 * (1 - Math.exp(-(t - tt) * 3)) : 0);
  const q = atS(G.main, s);
  const off = sh.lane >= 0 ? q.wl * sh.lane : q.wr * sh.lane;
  const stuck = sstep(STOP_T - 0.2, STOP_T + 1.2, t);
  const shake = stuck * Math.sin(t * 30 + sh.ph) * 0.03 * (1 - sstep(STOP_T + 1.2, STOP_T + 2.4, t));
  const sway = Math.sin(t * 1.4 + sh.ph) * 0.04 * (1 - stuck);
  return { x: q.x + q.nx * off, y: q.y + q.ny * off, ang: q.ang + sway + shake + stuck * sh.spin * 0.55, stuck, s };
}

// ---------- thủy quân, bộ binh Đại Việt ----------
const AMB = [
  { creek: 'nhu', label: 'Phục binh', n: 5, side: 1 },
  { creek: 'rut', label: 'Phục binh', n: 6, side: 1 },
  { creek: 'kenh', label: 'Phục binh', n: 6, side: 1 },
  { creek: 'tn1', label: 'Phục binh', n: 5, side: -1 },
  { creek: 'tn2', label: 'Phục binh', n: 6, side: -1 },
];
const BOATS = [];
function buildBoats() {
  const R = rng(938);
  AMB.forEach((g, gi) => {
    const cr = G.creeks[g.creek];
    for (let k = 0; k < g.n; k++) {
      BOATS.push({ g: gi, cr, hideS: cr.len * (0.45 + k * 0.085), target: Math.floor(R() * SHIPS.length), off: (R() - 0.5) * 1.6, ph: R() * 6.28, start: 19.4 + gi * 0.25 + k * 0.12 + R() * 0.3, lateral: (R() - 0.5) * 20 });
    }
  });
}
function boatState(b, t) {
  const cr = b.cr;
  const hid = atS(cr, b.hideS), mouth = atS(cr, 12);
  const u1 = sstep(b.start, b.start + 1.6, t);               // ra cửa lạch
  const u2 = sstep(b.start + 1.2, b.start + 4.2, t);         // áp sát thuyền giặc
  const sh = shipState(SHIPS[b.target], t);
  let x = lerp(hid.x, mouth.x, u1), y = lerp(hid.y, mouth.y, u1);
  const tx = sh.x + Math.cos(sh.ang + 1.57 * Math.sign(b.off)) * (20 + Math.abs(b.off) * 8) + Math.cos(sh.ang) * b.off * 14;
  const ty = sh.y + Math.sin(sh.ang + 1.57 * Math.sign(b.off)) * (20 + Math.abs(b.off) * 8) + Math.sin(sh.ang) * b.off * 14;
  x = lerp(x, tx, u2); y = lerp(y, ty, u2);
  let ang;
  if (u2 > 0.02) ang = Math.atan2(ty - mouth.y, tx - mouth.x); else ang = hid.ang + Math.PI;
  ang += Math.sin(t * 2 + b.ph) * 0.05;
  return { x, y, ang, hidden: t < b.start, moving: u2 > 0 && u2 < 1 };
}
const UNITS = [ // bộ binh hai bờ
  { s: 2160, side: 1, d: 1.55 }, { s: 2480, side: 1, d: 1.7 }, { s: 2860, side: 1, d: 1.6 },
  { s: 2220, side: -1, d: 1.6 }, { s: 2560, side: -1, d: 1.55 }, { s: 2900, side: -1, d: 1.6 },
];
function unitPos(u) { const q = atS(G.main, u.s); const w = (u.side > 0 ? q.wl : q.wr) * u.d * u.side; return { x: q.x + q.nx * w, y: q.y + q.ny * w, ang: q.ang }; }

// ---------- vẽ biểu tượng ----------
function junk(x, y, ang, sc, alpha, gray, flag = true) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(ang); ctx.scale(sc, sc); ctx.globalAlpha = alpha;
  ctx.shadowColor = 'rgba(0,0,0,0.35)'; ctx.shadowBlur = 6; ctx.shadowOffsetY = 3;
  ctx.beginPath(); // thân thuyền nhìn từ trên: đuôi vuông, mũi thuôn
  ctx.moveTo(-22, -7.5); ctx.lineTo(12, -7.5); ctx.quadraticCurveTo(24, -6, 26, 0); ctx.quadraticCurveTo(24, 6, 12, 7.5); ctx.lineTo(-22, 7.5); ctx.quadraticCurveTo(-25, 0, -22, -7.5); ctx.closePath();
  ctx.fillStyle = gray ? '#6d6f73' : C.yuan; ctx.fill();
  ctx.shadowColor = 'transparent';
  ctx.lineWidth = 2; ctx.strokeStyle = gray ? '#c9c6bd' : C.yuanRim; ctx.stroke();
  // buồm vách lá: ba thanh ngang
  ctx.fillStyle = gray ? '#9a9890' : '#c8b48a';
  for (const bx of [-13, 0, 11]) { ctx.fillRect(bx - 1.6, -10.5, 3.2, 21); }
  ctx.fillStyle = gray ? '#55575b' : '#16203a'; ctx.fillRect(-21, -4, 6, 8);
  if (flag && !gray) { ctx.fillStyle = '#d9a441'; ctx.beginPath(); ctx.moveTo(-22, -7); ctx.lineTo(-30, -11); ctx.lineTo(-22, -3); ctx.fill(); }
  ctx.restore();
}
function vboat(x, y, ang, sc, alpha, t, ph) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(ang); ctx.scale(sc, sc); ctx.globalAlpha = alpha;
  ctx.shadowColor = 'rgba(0,0,0,0.35)'; ctx.shadowBlur = 4; ctx.shadowOffsetY = 2;
  ctx.beginPath(); ctx.moveTo(-14, -3.4); ctx.quadraticCurveTo(6, -4.4, 15, 0); ctx.quadraticCurveTo(6, 4.4, -14, 3.4); ctx.quadraticCurveTo(-16, 0, -14, -3.4); ctx.closePath();
  ctx.fillStyle = C.viet; ctx.fill(); ctx.shadowColor = 'transparent';
  ctx.lineWidth = 1.4; ctx.strokeStyle = C.vietRim; ctx.stroke();
  ctx.strokeStyle = 'rgba(255,240,220,0.85)'; ctx.lineWidth = 1.1; const o = Math.sin(t * 9 + ph) * 2.5;
  for (const bx of [-8, -2, 4]) { ctx.beginPath(); ctx.moveTo(bx, -3.5); ctx.lineTo(bx + o, -8); ctx.moveTo(bx, 3.5); ctx.lineTo(bx + o, 8); ctx.stroke(); }
  ctx.restore();
}
function infantry(x, y, sc, alpha) { // ký hiệu bộ binh: khung chữ nhật có chéo
  ctx.save(); ctx.translate(x, y); ctx.scale(sc, sc); ctx.globalAlpha = alpha;
  ctx.shadowColor = 'rgba(0,0,0,0.4)'; ctx.shadowBlur = 6; ctx.shadowOffsetY = 2;
  ctx.fillStyle = C.viet; ctx.fillRect(-20, -13, 40, 26); ctx.shadowColor = 'transparent';
  ctx.strokeStyle = C.vietRim; ctx.lineWidth = 2.2; ctx.strokeRect(-20, -13, 40, 26);
  ctx.beginPath(); ctx.moveTo(-20, -13); ctx.lineTo(20, 13); ctx.moveTo(20, -13); ctx.lineTo(-20, 13); ctx.stroke();
  ctx.restore();
}

// ---------- chữ ----------
function txt(s, x, y, o) {
  ctx.save(); ctx.font = o.font; ctx.textAlign = o.align || 'center'; ctx.textBaseline = o.base || 'middle';
  if (o.ls) ctx.letterSpacing = o.ls + 'px';
  ctx.globalAlpha = o.a ?? 1;
  if (o.halo) { ctx.lineJoin = 'round'; ctx.lineWidth = o.haloW || 5; ctx.strokeStyle = o.halo; ctx.strokeText(s, x, y); }
  if (o.shadow) { ctx.shadowColor = o.shadow; ctx.shadowBlur = o.sb || 8; ctx.shadowOffsetY = o.so ?? 2; }
  ctx.fillStyle = o.fill; ctx.fillText(s, x, y); ctx.restore();
}
function curvedLabel(r, s0, str, font, fill, halo, alpha, flip = false) {
  ctx.save(); ctx.font = font; ctx.letterSpacing = '3px';
  const widths = [...str].map(ch => ctx.measureText(ch).width + 3);
  const total = widths.reduce((a, b) => a + b, 0) / CAM.s; // độ dài theo thế giới
  let s = s0 - total / 2;
  [...str].forEach((ch, i) => {
    const wv = widths[i] / CAM.s; const q = atS(r, s + wv / 2);
    const [x, y] = W2S(q.x, q.y);
    ctx.save(); ctx.translate(x, y); ctx.rotate(q.ang + (flip ? Math.PI : 0)); ctx.globalAlpha = alpha;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round'; ctx.lineWidth = 5; ctx.strokeStyle = halo; ctx.strokeText(ch, 0, 0); ctx.fillStyle = fill; ctx.fillText(ch, 0, 0);
    ctx.restore(); s += wv;
  });
  ctx.restore();
}

// ---------- mũi tên tấn công ----------
function attackArrow(pts, prog, w, alpha) { // pts: điểm thế giới theo đường cong
  if (prog <= 0) return;
  const n = 60, path = [];
  const bez = (t) => { const [a, b, c, d] = pts; const u = 1 - t; return [u * u * u * a[0] + 3 * u * u * t * b[0] + 3 * u * t * t * c[0] + t * t * t * d[0], u * u * u * a[1] + 3 * u * u * t * b[1] + 3 * u * t * t * c[1] + t * t * t * d[1]]; };
  for (let i = 0; i <= n; i++) path.push(bez(i / n * prog));
  const L = path.length, left = [], right = [];
  for (let i = 0; i < L; i++) {
    const a = path[Math.max(0, i - 1)], b = path[Math.min(L - 1, i + 1)]; let dx = b[0] - a[0], dy = b[1] - a[1]; const l = Math.hypot(dx, dy) || 1; dx /= l; dy /= l;
    const ww = w * (0.35 + 0.65 * (i / (L - 1)));
    left.push([path[i][0] - dy * ww, path[i][1] + dx * ww]); right.push([path[i][0] + dy * ww, path[i][1] - dx * ww]);
  }
  const e = path[L - 1], p2 = path[L - 4] || path[0]; let dx = e[0] - p2[0], dy = e[1] - p2[1]; const l = Math.hypot(dx, dy) || 1; dx /= l; dy /= l;
  const hw = w * 2.1, hl = w * 2.6;
  ctx.save(); ctx.globalAlpha = alpha;
  ctx.beginPath(); left.forEach((p, i) => i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]));
  ctx.lineTo(e[0] - dy * hw, e[1] + dx * hw); ctx.lineTo(e[0] + dx * hl, e[1] + dy * hl); ctx.lineTo(e[0] + dy * hw, e[1] - dx * hw);
  for (let i = L - 1; i >= 0; i--) ctx.lineTo(right[i][0], right[i][1]); ctx.closePath();
  const g = ctx.createLinearGradient(path[0][0], path[0][1], e[0], e[1]); g.addColorStop(0, 'rgba(194,55,43,0.15)'); g.addColorStop(0.5, 'rgba(194,55,43,0.85)'); g.addColorStop(1, 'rgba(214,62,46,0.98)');
  ctx.shadowColor = 'rgba(0,0,0,0.35)'; ctx.shadowBlur = 10; ctx.shadowOffsetY = 4;
  ctx.fillStyle = g; ctx.fill(); ctx.shadowColor = 'transparent'; ctx.lineWidth = 2.5 / CAM.s; ctx.strokeStyle = 'rgba(255,240,220,0.9)'; ctx.stroke();
  ctx.restore();
}
function arrowsFor(t) {
  const A = [];
  for (const u of UNITS) {
    const p = unitPos(u), q = atS(G.main, u.s);
    const tip = { x: q.x + q.nx * (u.side > 0 ? q.wl : q.wr) * 0.25 * u.side, y: q.y + q.ny * (u.side > 0 ? q.wl : q.wr) * 0.25 * u.side };
    const nx = q.nx * u.side, ny = q.ny * u.side;
    A.push([[p.x + nx * 40, p.y + ny * 40], [p.x - nx * 10 - Math.cos(q.ang) * 80, p.y - ny * 10 - Math.sin(q.ang) * 80], [tip.x + nx * 60, tip.y + ny * 60], [tip.x, tip.y]]);
  }
  return A;
}

// ---------- mũi tên bắn (tên như mưa) ----------
function volleys(t) {
  if (t < 20.0 || t > 26.0) return;
  const R = rng(77); const s = CAM.s;
  ctx.save(); ctx.lineCap = 'round';
  for (const u of UNITS) {
    const p = unitPos(u);
    for (let k = 0; k < 90; k++) {
      const t0 = 20.0 + R() * 5.6, dur = 0.7 + R() * 0.5; const a = (t - t0) / dur;
      const tg = SHIPS[Math.floor(R() * SHIPS.length)]; const jx = (R() - 0.5) * 50, jy = (R() - 0.5) * 50;
      if (a < 0 || a > 1) continue;
      const st = shipState(tg, t0 + dur);
      const x0 = p.x + (R() - 0.5) * 30, y0 = p.y + (R() - 0.5) * 20, x1 = st.x + jx, y1 = st.y + jy;
      const x = lerp(x0, x1, a), y = lerp(y0, y1, a) - Math.sin(a * Math.PI) * 26;
      const xb = lerp(x0, x1, Math.max(0, a - 0.08)), yb = lerp(y0, y1, Math.max(0, a - 0.08)) - Math.sin(Math.max(0, a - 0.08) * Math.PI) * 26;
      const [X, Y] = W2S(x, y), [XB, YB] = W2S(xb, yb);
      ctx.globalAlpha = 0.9 * Math.sin(a * Math.PI) ** 0.4;
      ctx.strokeStyle = 'rgba(20,14,10,0.7)'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(XB, YB); ctx.lineTo(X, Y); ctx.stroke();
      ctx.strokeStyle = '#fff1d6'; ctx.lineWidth = 1.4; ctx.beginPath(); ctx.moveTo(XB, YB); ctx.lineTo(X, Y); ctx.stroke();
    }
  }
  ctx.restore();
}

// ---------- vẽ một khung ----------
function drawWater(t) {
  const k = tide(t), lo = low(t);
  // bãi bùn lộ ra khi nước ròng
  ctx.fillStyle = MUD;
  for (const r of [G.main, G.chanh, ...Object.values(G.creeks)]) { bankPath(r, 1.02, 1.02); ctx.fill(); }
  seaPath(0); ctx.fill();
  // viền bùn ướt
  ctx.save(); ctx.globalAlpha = 0.5 * lo; ctx.strokeStyle = C.mudDark; ctx.lineWidth = 3;
  for (const r of [G.main, G.chanh]) { bankPath(r, k + 0.05, k + 0.05); ctx.stroke(); } ctx.restore();
  // mặt nước
  const wcol = C.water;
  ctx.fillStyle = wcol;
  bankPath(G.main, k, k); ctx.fill();
  bankPath(G.chanh, lerp(1, 0.7, lo), lerp(1, 0.7, lo)); ctx.fill();
  for (const r of Object.values(G.creeks)) { bankPath(r, lerp(1, 0.55, lo), lerp(1, 0.55, lo)); ctx.fill(); }
  seaPath(lo * 110); ctx.fill();
  // nước nông ven bờ, vân nước
  ctx.save(); bankPath(G.main, k, k); ctx.clip();
  ctx.strokeStyle = '#6fa9ad'; ctx.globalAlpha = 0.35; ctx.lineWidth = 34; ctx.filter = `blur(${Math.round(8 * CAM.s)}px)`;
  for (const side of [1, -1]) { sidePath(G.main, k, side); ctx.stroke(); }
  ctx.filter = 'none'; ctx.globalAlpha = 0.5; ctx.fillStyle = WTEX; ctx.translate(-t * 6, -t * 3); ctx.fillRect(-200, -200, 4400, 2600);
  ctx.restore();
  ctx.save(); bankPath(G.chanh, lerp(1, 0.7, lo), lerp(1, 0.7, lo)); ctx.clip();
  ctx.strokeStyle = '#6fa9ad'; ctx.globalAlpha = 0.3; ctx.lineWidth = 26; ctx.filter = `blur(${Math.round(8 * CAM.s)}px)`;
  for (const side of [1, -1]) { sidePath(G.chanh, lerp(1, 0.7, lo), side, 20); ctx.stroke(); }
  ctx.filter = 'none'; ctx.globalAlpha = 0.5; ctx.fillStyle = WTEX; ctx.translate(-t * 6, -t * 3); ctx.fillRect(-200, -200, 4400, 2600);
  ctx.restore();
  // lòng lạch sâu
  ctx.save(); ctx.filter = `blur(${Math.round(18 * CAM.s)}px)`; ctx.fillStyle = C.waterDeep; ctx.globalAlpha = 0.75;
  bankPath(G.main, 0.42 * k, 0.42 * k); ctx.fill(); bankPath(G.chanh, 0.35, 0.35); ctx.fill(); ctx.restore();
  // đường nước ven bờ kiểu bản đồ cổ
  ctx.save(); ctx.strokeStyle = C.waterHi; ctx.lineCap = 'round';
  const rip = [[1.0, 2.2, 0.55, []], [0.86, 1.4, 0.22, [26, 18]], [0.72, 1.1, 0.13, [14, 22]]];
  const clipOut = (rs, ks) => rs.forEach((r, i) => { ctx.beginPath(); ctx.rect(-1500, -1500, 7000, 5500); bankPath(r, ks[i], ks[i], 0, null, false); ctx.clip('evenodd'); });
  const kc = lerp(1, 0.7, lo), kk = lerp(1, 0.55, lo), CR = Object.values(G.creeks);
  ctx.save(); clipOut([G.chanh, ...CR], [kc * 1.04, ...CR.map(() => kk * 1.1)]);
  for (const [f, lw, al, dash] of rip) {
    ctx.globalAlpha = al; ctx.lineWidth = lw / CAM.s * 1.3; ctx.setLineDash(dash.map(d => d / CAM.s)); ctx.lineDashOffset = -t * 30 / CAM.s;
    for (const side of [1, -1]) { sidePath(G.main, k * f, side); ctx.stroke(); }
  }
  ctx.restore(); ctx.save(); clipOut([G.main], [k * 1.03]);
  for (const [f, lw, al, dash] of rip) {
    ctx.globalAlpha = al; ctx.lineWidth = lw / CAM.s * 1.3; ctx.setLineDash(dash.map(d => d / CAM.s)); ctx.lineDashOffset = -t * 30 / CAM.s;
    for (const side of [1, -1]) { sidePath(G.chanh, kc * f, side); ctx.stroke(); }
  }
  ctx.restore();
  ctx.setLineDash([]); ctx.globalAlpha = 0.5; ctx.lineWidth = 2 / CAM.s;
  seaPath(lo * 110); ctx.stroke();
  ctx.restore();
  // sóng biển
  ctx.save(); ctx.strokeStyle = C.waterHi; ctx.globalAlpha = 0.18; ctx.lineWidth = 1.6 / CAM.s;
  const R = rng(9);
  for (let i = 0; i < 90; i++) {
    const x = 2700 + R() * 1300, y = 1500 + R() * 800; if (x + y * 0.79 < 3250 + 260 + lo * 100) continue;
    const dx = (t * 6 + R() * 40) % 40;
    ctx.beginPath(); ctx.moveTo(x - 22 + dx, y); ctx.quadraticCurveTo(x + dx, y - 8, x + 22 + dx, y); ctx.stroke();
  }
  ctx.restore();
}
function drawStakes(t) {
  const lo = low(t), k = tide(t);
  const vis = 0.28 * sstep(7.2, 8.2, t) + 0.72 * sstep(0.15, 0.85, lo);
  ctx.save(); ctx.lineCap = 'round';
  // nền vùng cọc
  for (const f of FIELDS) {
    const a = fade(t, 7.2, 40, 0.8);
    ctx.globalAlpha = 0.16 * a * (1 - lo) + 0.1 * lo;
    const q0 = atS(G.main, f.s0), q1 = atS(G.main, f.s1);
    ctx.beginPath();
    for (let s = f.s0; s <= f.s1; s += 12) { const q = atS(G.main, s); ctx.lineTo(q.x + q.nx * q.wl * f.cover[1], q.y + q.ny * q.wl * f.cover[1]); }
    for (let s = f.s1; s >= f.s0; s -= 12) { const q = atS(G.main, s); const w = f.cover[0] >= 0 ? q.wl * f.cover[0] : q.wr * f.cover[0]; ctx.lineTo(q.x + q.nx * w, q.y + q.ny * w); }
    ctx.closePath(); ctx.fillStyle = '#3a2a18'; ctx.fill();
    ctx.globalAlpha = 0.7 * fade(t, 7.4, 14.0, 0.6); ctx.setLineDash([10 / CAM.s, 8 / CAM.s]); ctx.lineWidth = 2.2 / CAM.s; ctx.strokeStyle = C.gold; ctx.stroke(); ctx.setLineDash([]);
  }
  for (const s of STAKES) {
    const dx = Math.cos(s.ang) * s.len, dy = Math.sin(s.ang) * s.len;
    ctx.globalAlpha = vis;
    ctx.strokeStyle = 'rgba(30,20,10,0.55)'; ctx.lineWidth = 4.2; ctx.beginPath(); ctx.moveTo(s.x + 1.5, s.y + 2); ctx.lineTo(s.x + dx + 1.5, s.y + dy + 2); ctx.stroke();
    ctx.strokeStyle = '#5a3f24'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(s.x, s.y); ctx.lineTo(s.x + dx, s.y + dy); ctx.stroke();
    ctx.strokeStyle = '#d9c29a'; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.moveTo(s.x + dx * 0.65, s.y + dy * 0.65); ctx.lineTo(s.x + dx, s.y + dy); ctx.stroke();
  }
  // nước phủ lên cọc khi còn ngập
  const ov = 0.5 * (1 - sstep(0.1, 0.75, lo)) * sstep(7.0, 8.0, t);
  if (ov > 0.005) for (const f of FIELDS) {
    ctx.beginPath();
    for (let s = f.s0 - 10; s <= f.s1 + 10; s += 12) { const q = atS(G.main, s); ctx.lineTo(q.x + q.nx * q.wl * 1.02, q.y + q.ny * q.wl * 1.02); }
    for (let s = f.s1 + 10; s >= f.s0 - 10; s -= 12) { const q = atS(G.main, s); const w = f.cover[0] >= 0 ? q.wl * (f.cover[0] - 0.04) : q.wr * (f.cover[0] - 0.04); ctx.lineTo(q.x + q.nx * w, q.y + q.ny * w); }
    ctx.closePath(); ctx.globalAlpha = ov; ctx.fillStyle = C.water; ctx.fill(); ctx.globalAlpha = ov * 0.9; ctx.fillStyle = WTEX; ctx.fill();
  }
  ctx.restore();
}
function drawUnits(t) {
  // phục binh ẩn trong các lạch
  for (const b of BOATS) {
    const st = boatState(b, t);
    const a = st.hidden ? 0.62 * fade(t, 7.6, 40, 0.8) : 1;
    if (a <= 0.01) continue;
    vboat(st.x, st.y, st.ang, 1.6, a, t, b.ph);
  }
  // thuyền Nguyên
  for (const sh of SHIPS) {
    const st = shipState(sh, t);
    const sinkU = sh.sink ? sstep(sh.sinkAt, sh.sinkAt + 2.4, t) : 0;
    const gray = t > (sh.sink ? sh.sinkAt + 0.6 : 25.2);
    const ent = sstep(-0.2, 0.6, t);
    if (sinkU > 0) { // gợn nước khi đắm
      ctx.save(); ctx.strokeStyle = C.waterHi;
      for (let r = 0; r < 3; r++) { const u = clamp(sinkU * 1.3 - r * 0.22, 0, 1); if (u <= 0 || u >= 1) continue; ctx.globalAlpha = (1 - u) * 0.8; ctx.lineWidth = 2.2 / CAM.s; ctx.beginPath(); ctx.ellipse(st.x, st.y, 14 + u * 46, 8 + u * 26, st.ang, 0, 6.29); ctx.stroke(); }
      ctx.restore();
    }
    const mv = (1 - st.stuck) * ent;
    if (mv > 0.02) { ctx.save(); ctx.strokeStyle = C.waterHi; ctx.lineCap = 'round';
      for (let k = 0; k < 2; k++) { const sd = k ? 1 : -1; ctx.globalAlpha = 0.45 * mv; ctx.lineWidth = 2.2 / CAM.s;
        const bx = st.x - Math.cos(st.ang) * 26, by = st.y - Math.sin(st.ang) * 26;
        ctx.beginPath(); ctx.moveTo(bx, by); ctx.lineTo(bx - Math.cos(st.ang + sd * 0.32) * 46, by - Math.sin(st.ang + sd * 0.32) * 46); ctx.stroke(); }
      ctx.restore(); }
    junk(st.x, st.y, st.ang, 1.3 - sinkU * 0.3, ent * (1 - sinkU * 0.82), gray);
    // va vào cọc
    const hitT = STOP_T + sh.row * 0.07; const hu = (t - hitT) / 0.9;
    if (hu > 0 && hu < 1) {
      ctx.save(); ctx.globalAlpha = (1 - hu); ctx.strokeStyle = '#fff6e0'; ctx.lineWidth = 2.4 / CAM.s;
      ctx.beginPath(); ctx.arc(st.x + Math.cos(st.ang) * 22, st.y + Math.sin(st.ang) * 22, 6 + hu * 30, 0, 6.29); ctx.stroke();
      for (let k = 0; k < 6; k++) { const a = k * 1.05 + sh.ph; const r0 = 8 + hu * 14, r1 = r0 + 10; const cx = st.x + Math.cos(st.ang) * 22, cy = st.y + Math.sin(st.ang) * 22; ctx.beginPath(); ctx.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0); ctx.lineTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1); ctx.stroke(); }
      ctx.restore();
    }
  }
}
function drawLabels(t) {
  screenT();
  const lo = low(t);
  // địa danh
  const P = [['QUẢNG YÊN', 2520, 470, 34], ['ĐẢO HÀ NAM', 2740, 1060, 30], ['THỦY NGUYÊN', 980, 1250, 34]];
  for (const [s, x, y, size] of P) {
    const [X, Y] = W2S(x, y); const sc = clamp(CAM.s / 0.7, 0.75, 1.2);
    const pa = s === 'ĐẢO HÀ NAM' ? 1 - fade(t, 7.6, 13.8, 0.5) : 1;
    txt(s, X, Y, { a: pa, font: `600 ${Math.round(size * sc)}px Mont`, ls: 7, fill: s === 'VỊNH BẮC BỘ' ? 'rgba(220,238,236,0.75)' : 'rgba(60,52,36,0.72)', halo: s === 'VỊNH BẮC BỘ' ? 'rgba(20,60,70,0.4)' : 'rgba(245,236,210,0.55)', haloW: 6 });
  }
  const rs = clamp(CAM.s / 0.7, 0.8, 1.25);
  curvedLabel(G.main, 1560, 'Sông Bạch Đằng', `italic 600 ${Math.round(30 * rs)}px LoraI`, '#e8f3f1', 'rgba(18,58,68,0.75)', 0.95);
  curvedLabel(G.chanh, 760, 'Sông Chanh', `italic 600 ${Math.round(24 * rs)}px LoraI`, '#e8f3f1', 'rgba(18,58,68,0.75)', 0.9);
  // từ Vạn Kiếp
  { const a = fade(t, 0.6, 8.5, 0.6); if (a > 0) { const [X, Y] = W2S(520, 470); txt('từ Vạn Kiếp ⟶', X, Y + 46, { font: 'italic 500 24px LoraI', fill: '#3a3122', halo: 'rgba(245,236,210,0.8)', haloW: 5, a, align: 'left' }); } }
  // ra biển
  { const [X, Y] = W2S(3330, 1640); txt('ra biển ⟶', X, Y, { font: 'italic 500 24px LoraI', fill: '#e8f3f1', halo: 'rgba(18,58,68,0.6)', haloW: 5, a: 0.85 }); }
  // tên bãi cọc
  for (const f of FIELDS) {
    const big = fade(t, 7.8, 13.6, 0.6), small = sstep(13.2, 14.0, t);
    const q = atS(G.main, (f.s0 + f.s1) / 2); const ax = q.x + q.nx * q.wl * 0.6, ay = q.y + q.ny * q.wl * 0.6;
    const [AX, AY] = W2S(ax, ay); const LX = AX + f.lab[0] * (CAM.s / 0.8), LY = AY + f.lab[1] * (CAM.s / 0.8);
    if (big > 0) {
      ctx.save(); ctx.globalAlpha = big; ctx.strokeStyle = C.gold; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(AX, AY); ctx.lineTo(LX, LY + 20); ctx.stroke();
      ctx.fillStyle = C.gold; ctx.beginPath(); ctx.arc(AX, AY, 5, 0, 6.29); ctx.fill();
      ctx.font = '700 25px Mont'; const w = ctx.measureText(f.name).width + 34;
      ctx.fillStyle = 'rgba(20,18,14,0.78)'; ctx.beginPath(); ctx.roundRect(LX - w / 2, LY - 22, w, 44, 6); ctx.fill(); ctx.strokeStyle = C.gold; ctx.lineWidth = 1.6; ctx.stroke(); ctx.restore();
      txt(f.name, LX, LY + 1, { font: '700 25px Mont', fill: C.cream, a: big });
    }
    if (small > 0 && t < 26) {
      const short = f.name.replace('Bãi cọc ', '');
      txt(short, AX + f.lab[0] * 0.25, AY + f.lab[1] * 0.3, { font: '600 21px Mont', fill: '#f6ead0', halo: 'rgba(30,24,16,0.8)', haloW: 5, a: small * (1 - sstep(25.2, 26, t)) });
    }
  }
  // nhãn phục binh
  const ha = fade(t, 8.2, 19.6, 0.6);
  if (ha > 0) AMB.forEach((g, gi) => {
    const cr = G.creeks[g.creek]; const q = atS(cr, cr.len * (g.creek === 'nhu' ? 0.42 : 0.66)); const [X, Y] = W2S(q.x, q.y);
    const pulse = 0.5 + 0.5 * Math.sin(t * 4 + gi);
    ctx.save(); ctx.globalAlpha = ha * (0.55 + 0.35 * pulse); ctx.strokeStyle = '#ffd9cf'; ctx.lineWidth = 2; ctx.setLineDash([7, 6]);
    ctx.beginPath(); ctx.arc(X, Y, 62 * CAM.s / 0.8, 0, 6.29); ctx.stroke(); ctx.restore();
    txt('Phục binh', X, Y - 82 * CAM.s / 0.8, { font: '700 21px Mont', fill: '#fff1ea', halo: 'rgba(140,30,22,0.85)', haloW: 6, a: ha * sstep(13.4, 14.0, t) });
  });
}
function drawUI(t) {
  screenT();
  // tối viền
  const vg = ctx.createRadialGradient(SW / 2, SH / 2, SH * 0.42, SW / 2, SH / 2, SH * 1.05);
  vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(10,8,5,0.42)'); ctx.fillStyle = vg; ctx.fillRect(0, 0, SW, SH);
  // khung tên trận
  const ta = sstep(0.2, 1.0, t);
  ctx.save(); ctx.globalAlpha = ta;
  ctx.fillStyle = 'rgba(18,16,12,0.72)'; ctx.beginPath(); ctx.roundRect(48, 44, 640, 128, 10); ctx.fill();
  ctx.strokeStyle = 'rgba(232,190,96,0.85)'; ctx.lineWidth = 2; ctx.stroke();
  ctx.fillStyle = C.gold; ctx.fillRect(70, 68, 6, 80); ctx.restore();
  txt(OPT.ten, 96, 96, { font: '700 46px Lora', ls: 3, fill: '#f3e4bf', align: 'left', a: ta });
  txt(OPT.phu, 98, 142, { font: '500 22px Mont', fill: '#e4dccb', align: 'left', a: ta });
  // nhãn sơ đồ minh họa
  ctx.save(); ctx.globalAlpha = ta; ctx.fillStyle = 'rgba(18,16,12,0.65)'; ctx.beginPath(); ctx.roundRect(SW - 300, 48, 252, 44, 8); ctx.fill(); ctx.strokeStyle = 'rgba(232,190,96,0.9)'; ctx.lineWidth = 2; ctx.stroke(); ctx.restore();
  txt('SƠ ĐỒ MINH HỌA', SW - 174, 71, { font: '700 21px Mont', ls: 2, fill: C.gold, a: ta });
  // la bàn
  ctx.save(); ctx.globalAlpha = ta * 0.9; ctx.translate(SW - 90, 160);
  ctx.fillStyle = 'rgba(18,16,12,0.55)'; ctx.beginPath(); ctx.arc(0, 0, 34, 0, 6.29); ctx.fill();
  ctx.fillStyle = '#f3e4bf'; ctx.beginPath(); ctx.moveTo(0, -26); ctx.lineTo(7, 0); ctx.lineTo(-7, 0); ctx.fill();
  ctx.fillStyle = 'rgba(243,228,191,0.45)'; ctx.beginPath(); ctx.moveTo(0, 26); ctx.lineTo(7, 0); ctx.lineTo(-7, 0); ctx.fill(); ctx.restore();
  txt('B', SW - 90, 108, { font: '700 18px Mont', fill: '#f3e4bf', a: ta });
  // thước thủy triều
  const ga = sstep(6.8, 7.6, t) * (1 - sstep(27, 27.8, t));
  if (ga > 0) {
    const x = SW - 118, y0 = 300, h = 330, lv = 1 - low(t);
    ctx.save(); ctx.globalAlpha = ga;
    ctx.fillStyle = 'rgba(18,16,12,0.7)'; ctx.beginPath(); ctx.roundRect(x - 62, y0 - 70, 124, h + 150, 12); ctx.fill(); ctx.strokeStyle = 'rgba(232,190,96,0.7)'; ctx.lineWidth = 1.6; ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.08)'; ctx.beginPath(); ctx.roundRect(x - 16, y0, 32, h, 16); ctx.fill();
    const fh = h * (0.18 + 0.78 * lv); const g = ctx.createLinearGradient(0, y0 + h - fh, 0, y0 + h); g.addColorStop(0, '#5fa7b5'); g.addColorStop(1, '#22505d');
    ctx.fillStyle = g; ctx.beginPath(); ctx.roundRect(x - 16, y0 + h - fh, 32, fh, 16); ctx.fill();
    ctx.strokeStyle = 'rgba(243,228,191,0.6)'; ctx.lineWidth = 1.5; for (let i = 0; i <= 6; i++) { ctx.beginPath(); ctx.moveTo(x + 22, y0 + i * h / 6); ctx.lineTo(x + 30, y0 + i * h / 6); ctx.stroke(); }
    ctx.restore();
    txt('THỦY TRIỀU', x, y0 - 40, { font: '700 17px Mont', ls: 1, fill: C.gold, a: ga });
    const lab = low(t) < 0.5 ? 'Nước lớn' : 'Nước ròng';
    txt(lab, x, y0 + h + 42, { font: '700 21px Mont', fill: C.cream, a: ga });
    if (low(t) > 0.05 && low(t) < 0.95) txt('▼ đang rút', x, y0 + h + 70, { font: '600 16px Mont', fill: '#9fd0d8', a: ga });
  }
  // chú giải
  const la = sstep(1.0, 1.8, t);
  if (la > 0) {
    const bx = 48, by = SH - 330, bw = 0; // chú giải đặt ở góc dưới phải
    const X0 = SW - 410, Y0 = SH - 250;
    ctx.save(); ctx.globalAlpha = la; ctx.fillStyle = 'rgba(18,16,12,0.72)'; ctx.beginPath(); ctx.roundRect(X0, Y0, 362, 206, 10); ctx.fill(); ctx.strokeStyle = 'rgba(232,190,96,0.7)'; ctx.lineWidth = 1.6; ctx.stroke(); ctx.restore();
    const items = [['ship', 'Thuyền chiến Nguyên'], ['boat', 'Thủy quân Đại Việt'], ['inf', 'Bộ binh Đại Việt'], ['stake', 'Bãi cọc gỗ đầu nhọn']];
    items.forEach(([k, s], i) => {
      const y = Y0 + 38 + i * 44, x = X0 + 44;
      ctx.save(); ctx.globalAlpha = la;
      if (k === 'ship') { ctx.setTransform(0.9, 0, 0, 0.9, x, y); junk(0, 0, 0, 1, la, false, true); }
      if (k === 'boat') { ctx.setTransform(1.3, 0, 0, 1.3, x, y); vboat(0, 0, 0, 1, la, 0, 0); }
      if (k === 'inf') { ctx.setTransform(0.75, 0, 0, 0.75, x, y); infantry(0, 0, 1, la); }
      if (k === 'stake') { ctx.setTransform(1, 0, 0, 1, x, y); ctx.lineCap = 'round'; for (let j = 0; j < 5; j++) { ctx.strokeStyle = '#5a3f24'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(-18 + j * 9, 7); ctx.lineTo(-24 + j * 9, -7); ctx.stroke(); ctx.strokeStyle = '#d9c29a'; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.moveTo(-22 + j * 9, -3); ctx.lineTo(-24 + j * 9, -7); ctx.stroke(); } }
      ctx.restore();
      txt(s, X0 + 92, y + 1, { font: '600 21px Mont', fill: C.cream, align: 'left', a: la });
    });
    txt('Không theo tỷ lệ · địa danh ngày nay', SW - 229, SH - 26, { font: '500 16px Mont', fill: 'rgba(240,232,214,0.75)', a: la, halo: 'rgba(0,0,0,0.5)', haloW: 4 });
  }
  // chú thích
  const CAPS = OPT.caps;
  for (const [a, b, l1, l2] of CAPS) {
    const al = fade(t, a, b, 0.5); if (al <= 0) continue;
    const x = 78, y = SH - 160, dy = (1 - sstep(a, a + 0.5, t)) * 18;
    ctx.save(); ctx.globalAlpha = al;
    ctx.font = '700 44px Mont'; const w1 = ctx.measureText(l1).width; ctx.font = '500 29px Mont'; const w2 = ctx.measureText(l2).width;
    const g = ctx.createLinearGradient(x - 40, 0, x + Math.max(w1, w2) + 120, 0); g.addColorStop(0, 'rgba(12,10,8,0.78)'); g.addColorStop(0.8, 'rgba(12,10,8,0.55)'); g.addColorStop(1, 'rgba(12,10,8,0)');
    ctx.fillStyle = g; ctx.fillRect(x - 40, y - 48 + dy, Math.max(w1, w2) + 160, 132);
    ctx.fillStyle = C.gold; ctx.fillRect(x - 22, y - 30 + dy, 6, 96); ctx.restore();
    txt(l1, x, y + dy, { font: '700 44px Mont', fill: '#ffffff', align: 'left', a: al, shadow: 'rgba(0,0,0,0.6)' });
    txt(l2, x + 2, y + 52 + dy, { font: '500 29px Mont', fill: '#ece6d8', align: 'left', a: al, shadow: 'rgba(0,0,0,0.6)' });
  }
  // mở đầu, kết thúc tối dần
  const fadeIn = 1 - sstep(0, 0.6, t), fadeOut = sstep(29.4, 30, t);
  if (fadeIn + fadeOut > 0) { ctx.fillStyle = `rgba(0,0,0,${Math.max(fadeIn, fadeOut)})`; ctx.fillRect(0, 0, SW, SH); }
}

function renderFrame(f) {
  const t = f / FPS; CAM = cam(t);
  screenT(); ctx.clearRect(0, 0, SW, SH);
  worldT();
  ctx.drawImage(LAND, 0, 0);
  drawWater(t);
  drawStakes(t);
  // mũi tên lớn
  const ap = sstep(19.3, 21.0, t), aa = 1 - sstep(23.6, 25.0, t) * 0.75;
  if (ap > 0 && aa > 0) arrowsFor(t).forEach((A, i) => attackArrow(A, clamp(ap * 1.3 - i * 0.05, 0, 1), 15, 0.92 * aa));
  drawUnits(t);
  // bộ binh hai bờ
  const ia = sstep(18.8, 19.6, t);
  if (ia > 0) for (const u of UNITS) { const p = unitPos(u); infantry(p.x, p.y, 1.0, ia); }
  volleys(t);
  // soái thuyền của Ô Mã Nhi
  { const fs = SHIPS[13]; const st = shipState(fs, t); const a1 = fade(t, 9.4, 13.4, 0.6), a2 = sstep(26.0, 26.8, t);
    if (a1 + a2 > 0) { ctx.save(); ctx.globalAlpha = Math.max(a1, a2); ctx.strokeStyle = a2 > 0 ? '#ff6b57' : C.gold; ctx.lineWidth = 3 / CAM.s; ctx.setLineDash([8 / CAM.s, 6 / CAM.s]);
      ctx.beginPath(); ctx.arc(st.x, st.y, 46, 0, 6.29); ctx.stroke(); ctx.restore();
      screenT(); const [X, Y] = W2S(st.x, st.y); const lab = a2 > 0 ? 'Ô Mã Nhi bị bắt' : 'Soái thuyền Ô Mã Nhi';
      txt(lab, X, Y - 46 * CAM.s - 26, { font: '700 22px Mont', fill: '#fff6e6', halo: a2 > 0 ? 'rgba(150,30,20,0.9)' : 'rgba(30,24,16,0.85)', haloW: 6, a: Math.max(a1, a2) }); worldT(); } }
  drawLabels(t);
  drawUI(t);
}


export const CAPS_MAC_DINH = [
    [0.8, 6.9, 'Sông Bạch Đằng, ngày 9/4/1288', 'Đoàn chiến thuyền của Ô Mã Nhi rút theo sông ra biển'],
    [7.4, 13.3, 'Dưới mặt nước là các bãi cọc gỗ đầu nhọn', 'quân Trần mai phục sẵn ở các nhánh sông hai bờ'],
    [13.8, 19.7, 'Nước triều rút, cọc nhô lên', 'thuyền Nguyên lao vào bãi cọc, vỡ và mắc kẹt'],
    [20.2, 25.6, 'Phục binh hai bờ đổ ra đánh', 'thuyền nhẹ vây ép, tên bắn như mưa'],
    [26.1, 29.9, 'Khoảng 400 chiến thuyền bị đánh chìm, bị bắt', 'Ô Mã Nhi bị bắt sống'],
];

export interface TuyChonBachDang {
  ten: string;
  phu: string;
  caps: Array<[number, number, string, string]>;
}

export const MAC_DINH_BACH_DANG: TuyChonBachDang = {
  ten: 'TRẬN BẠCH ĐẰNG',
  phu: 'Năm 1288 · Kháng chiến chống Nguyên lần thứ ba',
  caps: CAPS_MAC_DINH,
};

let daTai = null;
let ctxMau = null;

async function taiPhong(base) {
  const ds = [
    ['Mont', 'Montserrat.ttf', { weight: '100 900' }],
    ['Lora', 'Lora.ttf', { weight: '400 700' }],
    ['LoraI', 'LoraItalic.ttf', { weight: '400 700', style: 'italic' }],
  ];
  for (const [ten, tep, mo] of ds) {
    const f = new FontFace(ten, `url(${base}fonts/${tep})`, mo);
    await f.load();
    document.fonts.add(f);
  }
}

function taoMau() {
  const pc = document.createElement('canvas'); pc.width = pc.height = 96; const p = pc.getContext('2d');
  p.fillStyle = C.mud; p.fillRect(0, 0, 96, 96); const R = rng(3);
  for (let i = 0; i < 420; i++) { p.fillStyle = `rgba(${60 + R() * 40},${50 + R() * 30},${30},${0.12 + R() * 0.18})`; p.beginPath(); p.arc(R() * 96, R() * 96, 0.8 + R() * 1.6, 0, 6.29); p.fill(); }
  for (let i = 0; i < 6; i++) { p.strokeStyle = 'rgba(70,58,38,0.18)'; p.lineWidth = 1; p.beginPath(); const y = R() * 96; p.moveTo(0, y); p.bezierCurveTo(30, y + 6, 60, y - 6, 96, y); p.stroke(); }
  MUD = ctx.createPattern(pc, 'repeat');
  const wc = document.createElement('canvas'); wc.width = wc.height = 256; const w = wc.getContext('2d'); const R2 = rng(11);
  w.lineCap = 'round';
  for (let i = 0; i < 140; i++) { const x = R2() * 256, y = R2() * 256, l = 8 + R2() * 22; w.strokeStyle = `rgba(210,235,232,${0.05 + R2() * 0.10})`; w.lineWidth = 1 + R2() * 1.2; w.beginPath(); w.moveTo(x, y); w.quadraticCurveTo(x + l / 2, y - 2.5, x + l, y); w.stroke();
    for (const dx of [-256, 256]) { w.beginPath(); w.moveTo(x + dx, y); w.quadraticCurveTo(x + dx + l / 2, y - 2.5, x + dx + l, y); w.stroke(); } }
  for (let i = 0; i < 60; i++) { w.fillStyle = `rgba(10,40,50,${0.05 + R2() * 0.08})`; w.beginPath(); w.ellipse(R2() * 256, R2() * 256, 6 + R2() * 18, 2 + R2() * 5, 0, 0, 6.29); w.fill(); }
  WTEX = ctx.createPattern(wc, 'repeat');
}

/** Nạp địa hình, đường sông, phông chữ của mẫu (một lần). `base` là thư mục chứa land.jpg, geo.json, fonts/. */
export async function taiBachDang(base = '/nts/ban-do/') {
  if (!daTai) {
    daTai = (async () => {
      G = await (await fetch(base + 'bach-dang/geo.json')).json();
      prep(G.main); prep(G.chanh); for (const k in G.creeks) prep(G.creeks[k]);
      LAND = await createImageBitmap(await (await fetch(base + 'bach-dang/land.jpg')).blob());
      await taiPhong(base);
      buildStakes(); buildShips(); buildBoats();
    })();
    daTai.catch(() => { daTai = null; });
  }
  await daTai;
  return { W: SW, H: SH, FPS, DUR };
}

/** Vẽ khung hình ở giây `t` lên bút vẽ 2D cỡ 1920×1080. */
export function veBachDang(c2d, t, opt = MAC_DINH_BACH_DANG) {
  ctx = c2d; OPT = opt;
  if (ctxMau !== c2d) { taoMau(); ctxMau = c2d; }
  renderFrame(Math.round(t * FPS));
}
