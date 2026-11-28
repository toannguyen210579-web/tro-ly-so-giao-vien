// Máy chủ chơi online Sea Patrol (Cloudflare Workers + Durable Objects).
// /vao  : sảnh chọn phòng còn chỗ (tối đa 8 tàu) và trả tên phòng
// /bxh : bảng xếp hạng chung (tổng số tàu bắn chìm, số trận thắng của từng thuyền trưởng)
// /ws/<phòng> : nối WebSocket vào phòng; phòng tính toàn bộ trận đấu 20 lần mỗi giây (ai trúng, ai chìm), máy người chơi chỉ vẽ
import { DurableObject } from 'cloudflare:workers';
import { NHIP, TRAN, NGHI, HOI_SINH, TOI_DA, IT_NHAT, PHAO, TEN_LUA, MOI, dungBanDo, tauMoi, buocTau, cachThan, diemNham, choHoiSinh } from '../../da/src/online_luat.js';
import { wrapAngle, clamp } from '../../da/src/util.js';

const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type' };
const json = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { 'Content-Type': 'application/json', ...CORS } });

export default {
  async fetch(req, env) {
    const u = new URL(req.url);
    if (req.method === 'OPTIONS') return new Response(null, { headers: CORS });
    if (u.pathname === '/health') return json({ ok: true, ten: 'sea-patrol-online' });
    if (u.pathname === '/vao') return env.SANH.get(env.SANH.idFromName('sanh')).fetch(req);
    if (u.pathname === '/bxh' && req.method === 'GET') return env.BXH.get(env.BXH.idFromName('bxh')).fetch(req);
    if (u.pathname.startsWith('/ws/')) {
      if (req.headers.get('Upgrade') !== 'websocket') return json({ loi: 'can websocket' }, 426);
      const ten = u.pathname.slice(4).replace(/[^a-z0-9-]/gi, '').slice(0, 24) || 'p1';
      return env.PHONG.get(env.PHONG.idFromName(ten)).fetch(req);
    }
    return json({ ten: 'Sea Patrol online', vao: '/vao', ws: '/ws/<phong>' });
  },
};

// ---------------- sảnh: biết phòng nào còn chỗ ----------------
export class Sanh extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env); this.phong = new Map(); this.dem = 0;
    // giữ danh sách phòng trong bộ nhớ lâu dài của sảnh: sảnh có thể bị tắt khi rảnh, mở lại vẫn biết phòng nào đang chơi
    ctx.blockConcurrencyWhile(async () => { const v = await ctx.storage.get('phong'); if (Array.isArray(v)) this.phong = new Map(v); this.dem = (await ctx.storage.get('dem')) || 0; });
  }
  async luu() { await this.ctx.storage.put({ phong: [...this.phong], dem: this.dem }); }
  async fetch(req) {
    const u = new URL(req.url);
    const bay = Date.now();
    if (u.pathname === '/bao' && req.method === 'POST') {
      const d = await req.json();
      if (d.n > 0) this.phong.set(d.id, { n: d.n, t: bay }); else this.phong.delete(d.id);
      await this.luu();
      return json({ ok: true });
    }
    // phòng đông người nhất mà còn chỗ (để người chơi gặp nhau), báo cáo trong 60 giây gần đây
    let chon = null, dong = -1;
    for (const [id, p] of this.phong) {
      if (bay - p.t > 60000) { this.phong.delete(id); continue; }
      if (p.n < TOI_DA && p.n > dong) { dong = p.n; chon = id; }
    }
    if (!chon) { chon = 'p' + (++this.dem) + '-' + Math.random().toString(36).slice(2, 6); this.phong.set(chon, { n: 0, t: bay }); }
    else this.phong.get(chon).n++;    // giữ chỗ ngay để hai người vào cùng lúc không tràn phòng
    await this.luu();
    return json({ phong: chon, dang: [...this.phong.values()].reduce((a, p) => a + p.n, 0) });
  }
}

// ---------------- bảng xếp hạng: cộng dồn sau mỗi trận ----------------
const MA_OK = /^[a-z0-9]{12,32}$/;
export class BangXH extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env); this.sql = ctx.storage.sql;
    this.sql.exec('CREATE TABLE IF NOT EXISTS nguoi (ma TEXT PRIMARY KEY, ten TEXT, ha INTEGER DEFAULT 0, chim INTEGER DEFAULT 0, tran INTEGER DEFAULT 0, thang INTEGER DEFAULT 0, lan INTEGER DEFAULT 0)');
    this.sql.exec('CREATE INDEX IF NOT EXISTS nguoi_ha ON nguoi (ha DESC, thang DESC)');
  }
  async fetch(req) {
    const u = new URL(req.url);
    if (u.pathname === '/cong' && req.method === 'POST') {
      const d = await req.json(), bay = Date.now();
      for (const r of (d.ds || []).slice(0, 16)) {
        if (!MA_OK.test(r.ma || '')) continue;
        const ten = String(r.ten || '').replace(/[<>&"]/g, '').trim().slice(0, 16) || 'Captain';
        const ha = clamp(r.ha | 0, 0, 200), chim = clamp(r.chim | 0, 0, 200), tran = clamp(r.tran | 0, 0, 1), thang = clamp(r.thang | 0, 0, 1);
        this.sql.exec('INSERT INTO nguoi (ma, ten, ha, chim, tran, thang, lan) VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT(ma) DO UPDATE SET ten = excluded.ten, ha = ha + excluded.ha, chim = chim + excluded.chim, tran = tran + excluded.tran, thang = thang + excluded.thang, lan = excluded.lan', r.ma, ten, ha, chim, tran, thang, bay);
      }
      return json({ ok: true });
    }
    const top = this.sql.exec('SELECT ten, ha, chim, tran, thang FROM nguoi ORDER BY ha DESC, thang DESC, lan ASC LIMIT 20').toArray().map(r => [r.ten, r.ha, r.chim, r.tran, r.thang]);
    const tong = this.sql.exec('SELECT COUNT(*) AS n FROM nguoi').one().n;
    let toi = null; const ma = u.searchParams.get('ma') || '';
    if (MA_OK.test(ma)) {
      const r = this.sql.exec('SELECT ten, ha, chim, tran, thang, lan FROM nguoi WHERE ma = ?', ma).toArray()[0];
      if (r) { const h = this.sql.exec('SELECT COUNT(*) AS n FROM nguoi WHERE ha > ? OR (ha = ? AND thang > ?)', r.ha, r.ha, r.thang).one().n + 1; toi = [h, r.ten, r.ha, r.chim, r.tran, r.thang]; }
    }
    return json({ top, toi, tong });
  }
}

// ---------------- phòng: một trận đấu tự do ----------------
const TEN_MAY = ['Shark', 'Viper', 'Orca', 'Falcon', 'Kraken', 'Storm', 'Raven', 'Tiger'];
const LOAI = ['falcon', 'viper', 'thunder'];

export class Phong extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.TRAN = +env.TRAN_THU || TRAN;   // TRAN_THU: rút ngắn trận khi chạy thử
    this.ten = null; this.tau = new Map(); this.dan = []; this.tl = []; this.moi = []; this.su = [];
    this.so = 0; this.k = 0; this.gio = this.TRAN; this.tt = 0; this.bangT = 0; this.vong = null;
    const bd = dungBanDo(); this.cao = bd.cao;
  }

  async fetch(req) {
    const u = new URL(req.url);
    this.ten = this.ten || u.pathname.slice(4);
    const [kh, mc] = Object.values(new WebSocketPair());
    mc.accept();
    // phòng đã đủ người: báo máy khách tìm phòng khác, báo lại sảnh số người thật
    if (this.nguoi() >= TOI_DA) { try { mc.send(JSON.stringify({ t: 'day' })); mc.close(1000, 'day'); } catch (e) { } this.baoSanh(); return new Response(null, { status: 101, webSocket: kh }); }
    const id = ++this.so;
    const t = { id, ws: mc, ten: 'Player ' + id, loai: 'falcon', bot: false, b: null, vao: false, dk: { g: 0, l: 0, b: 0, tt: 0, k: 0, tl: 0, m: 0 }, tl0: 0, m0: 0, ha: 0, chim: 0 };
    this.tau.set(id, t);
    mc.addEventListener('message', ev => { try { this.nhan(t, JSON.parse(ev.data)); } catch (e) { } });
    const roi = () => { if (!this.tau.has(id)) return; this.baoBXH([t], false); this.tau.delete(id); this.su.push(['l', id]); this.baoSanh(); this.duMay(); };
    mc.addEventListener('close', roi); mc.addEventListener('error', roi);
    if (!this.vong) { this.truoc = Date.now(); this.vong = setInterval(() => this.nhip(), 1000 / NHIP); }
    return new Response(null, { status: 101, webSocket: kh });
  }

  nguoi() { let n = 0; for (const t of this.tau.values()) if (!t.bot) n++; return n; }

  baoSanh() {
    const n = this.nguoi();
    this.env.SANH.get(this.env.SANH.idFromName('sanh')).fetch('https://sanh/bao', { method: 'POST', body: JSON.stringify({ id: this.ten, n }) }).catch(() => { });
    if (n === 0 && this.vong) { clearInterval(this.vong); this.vong = null; this.tau.clear(); this.dan = []; this.tl = []; this.moi = []; this.gio = this.TRAN; this.tt = 0; }
  }

  nhan(t, d) {
    if (d.t === 'vao' && !t.vao) {
      t.vao = true;
      t.ten = String(d.ten || '').replace(/[<>&"]/g, '').trim().slice(0, 16) || t.ten;
      t.loai = LOAI.includes(d.loai) ? d.loai : 'falcon';
      t.ma = MA_OK.test(d.ma || '') ? d.ma : null; t.haBao = 0; t.chimBao = 0;
      this.sinh(t);
      this.gui(t, { t: 'chao', id: t.id, phong: this.ten, gio: this.gio, tt: this.tt, ds: [...this.tau.values()].filter(o => o.vao).map(o => [o.id, o.ten, o.loai, o.bot ? 1 : 0, o.ha, o.chim]) });
      this.su.push(['j', t.id, t.ten, t.loai, 0]);
      this.baoSanh(); this.duMay();
    } else if (d.t === 'dk') {
      const k = t.dk;
      k.g = +d.g || 0; k.l = +d.l || 0; k.b = d.b ? 1 : 0; k.tt = d.tt ? 1 : 0; k.k = d.k | 0;
      if ((d.tl | 0) > t.tl0) { t.tl0 = d.tl | 0; this.phongTL(t); }
      if ((d.m | 0) > t.m0) { t.m0 = d.m | 0; this.thaMoi(t); }
    }
  }

  gui(t, o) { if (!t.bot) try { t.ws.send(JSON.stringify(o)); } catch (e) { } }

  sinh(t) {
    const cu = t.b;
    t.b = tauMoi(t.loai);
    const p = choHoiSinh(this.cao, [...this.tau.values()].filter(o => o.b && o !== t && !o.b.dead).map(o => o.b));
    t.b.x = p.x; t.b.z = p.z; t.b.yaw = Math.atan2(-p.x, -150 - p.z);
    t.gunT = 0; t.bv = 3; t.tlCon = TEN_LUA.so; t.tlT = 0; t.moiCon = MOI.so; t.moiT = 0; t.tlCd = 0;
    if (cu) this.su.push(['r', t.id, Math.round(p.x), Math.round(p.z)]);
  }

  // thêm, bớt tàu máy để phòng luôn có ít nhất 4 tàu
  duMay() {
    const n = this.nguoi();
    if (n === 0) return;
    let may = [...this.tau.values()].filter(o => o.bot);
    while (n + may.length < IT_NHAT) {
      const id = ++this.so, ten = TEN_MAY[id % TEN_MAY.length] + ' (bot)';
      const t = { id, bot: true, ten, loai: LOAI[id % 3], vao: true, dk: { g: 0, l: 0, b: 0, tt: 0, k: 0 }, ha: 0, chim: 0, nao: { muc: 0, t: 0, chieu: 1 } };
      this.tau.set(id, t); this.sinh(t); this.su.push(['j', id, ten, t.loai, 1]); may.push(t);
    }
    while (may.length && n + may.length > IT_NHAT) { const t = may.pop(); this.tau.delete(t.id); this.su.push(['l', t.id]); }
  }

  nhip() {
    const bay = Date.now(), dt = clamp((bay - this.truoc) / 1000, 0.01, 0.1); this.truoc = bay;
    this.k++;
    if (this.k % (NHIP * 15) === 0) this.baoSanh();   // báo sảnh định kỳ: phòng vẫn đang chơi
    if (this.tt === 0) { this.gio -= dt; if (this.gio <= 0) this.hetTran(); }
    else { this.gio -= dt; if (this.gio <= 0) this.tranMoi(); }
    const ds = [...this.tau.values()].filter(t => t.vao && t.b);
    for (const t of ds) {
      const b = t.b;
      if (b.dead) { b.deadT += dt; if (b.deadT > HOI_SINH && this.tt === 0) this.sinh(t); continue; }
      if (t.bv > 0) t.bv -= dt;
      if (t.bot) this.oc(t, ds, dt);
      const k = t.dk;
      const st = buocTau(b, k.g, k.l, k.tt, dt, this.cao);
      if (st > 0) this.trung(t, st, null, b.x, 1, b.z);
      if (b.hp < b.maxHp && (t.yenT = (t.yenT || 0) + dt) > 5) b.hp = Math.min(b.maxHp, b.hp + 2.5 * dt);
      t.gunT -= dt; t.tlCd -= dt;
      if (t.tlCon < TEN_LUA.so && (t.tlT += dt) > TEN_LUA.nap) { t.tlCon++; t.tlT = 0; }
      if (t.moiCon < MOI.so && (t.moiT += dt) > MOI.nap) { t.moiCon++; t.moiT = 0; }
      if (k.b && t.gunT <= 0 && this.tt === 0) this.ban(t, ds);
    }
    this.chayDan(dt, ds); this.chayTL(dt, ds); this.sauNong(dt, ds);
    for (let i = this.moi.length - 1; i >= 0; i--) { const m = this.moi[i]; m.song -= dt; m.y = Math.max(1, m.y - 4 * dt); if (m.song <= 0) this.moi.splice(i, 1); }
    // gửi cảnh (20 lần/giây), bảng điểm (1 lần/giây)
    const r = v => Math.round(v * 10) / 10;
    const s = { t: 's', k: this.k, gio: Math.max(0, Math.round(this.gio * 10) / 10), tt: this.tt,
      b: ds.map(t => [t.id, r(t.b.x), r(t.b.z), Math.round(t.b.yaw * 1000) / 1000, r(t.b.speed), Math.round(t.b.hp), (t.b.dead ? 1 : 0) | (t.b.boost ? 2 : 0) | (t.bv > 0 ? 4 : 0), r(t.b.thr), t.tlCon, t.moiCon]),
      m: this.tl.map(m => [m.id, r(m.x), r(m.y), r(m.z), r(m.vx), r(m.vy), r(m.vz), m.chu, m.dich]),
      e: this.su };
    const chu = JSON.stringify(s);
    this.su = [];
    for (const t of this.tau.values()) if (!t.bot && t.vao) try { t.ws.send(chu); } catch (e) { }
    if ((this.bangT -= dt) <= 0) { this.bangT = 1; const bg = JSON.stringify({ t: 'bang', ds: [...this.tau.values()].filter(o => o.vao).map(o => [o.id, o.ten, o.ha, o.chim, o.bot ? 1 : 0, o.loai]) }); for (const t of this.tau.values()) if (!t.bot && t.vao) try { t.ws.send(bg); } catch (e) { } }
  }

  // gửi phần điểm mới của người chơi thật sang bảng xếp hạng chung
  baoBXH(ds, ketThuc, nhat) {
    const r = [];
    for (const t of ds) {
      if (t.bot || !t.vao || !t.ma) continue;
      const ha = t.ha - (t.haBao || 0), chim = t.chim - (t.chimBao || 0);
      t.haBao = t.ha; t.chimBao = t.chim;
      if (ha <= 0 && chim <= 0 && !ketThuc) continue;
      r.push({ ma: t.ma, ten: t.ten, ha, chim, tran: ketThuc ? 1 : 0, thang: ketThuc && nhat === t && t.ha > 0 ? 1 : 0 });
    }
    if (r.length) this.env.BXH.get(this.env.BXH.idFromName('bxh')).fetch('https://bxh/cong', { method: 'POST', body: JSON.stringify({ ds: r }) }).catch(() => { });
  }

  hetTran() {
    this.tt = 1; this.gio = NGHI;
    const ds = [...this.tau.values()].filter(o => o.vao).sort((a, b) => b.ha - a.ha || a.chim - b.chim);
    this.baoBXH(ds, true, ds[0]);
    const o = JSON.stringify({ t: 'het', ds: ds.map(o => [o.id, o.ten, o.ha, o.chim, o.bot ? 1 : 0]), sau: NGHI });
    for (const t of this.tau.values()) if (!t.bot && t.vao) try { t.ws.send(o); } catch (e) { }
  }
  tranMoi() {
    this.tt = 0; this.gio = this.TRAN; this.dan = []; this.tl = []; this.moi = [];
    for (const t of this.tau.values()) if (t.vao) { t.ha = 0; t.chim = 0; t.haBao = 0; t.chimBao = 0; this.sinh(t); }
    this.su.push(['n']);
  }

  // mục tiêu của pháo mũi: tàu khóa (nếu hợp lệ) hoặc tàu gần nhất trong tầm, trước mũi ±130°
  mucTieu(t, ds, tam, goc) {
    const b = t.b; let tot = null, bd = tam;
    for (const o of ds) {
      if (o === t || o.b.dead) continue;
      const dx = o.b.x - b.x, dz = o.b.z - b.z, d = Math.hypot(dx, dz);
      if (d > tam) continue;
      const rel = Math.abs(wrapAngle(Math.atan2(dx, dz) - b.yaw));
      if (rel > goc) continue;
      if (o.id === t.dk.k) return o;
      if (d < bd) { bd = d; tot = o; }
    }
    return tot;
  }

  ban(t, ds) {
    const b = t.b; t.gunT = 1 / PHAO.nhip; t.bv = 0;
    const lech = t.bot ? 3.2 : 1;   // tàu máy bắn kém chính xác hơn người
    const fx = Math.sin(b.yaw), fz = Math.cos(b.yaw);
    const ox = b.x + fx * 9.1, oy = 2.8, oz = b.z + fz * 9.1;
    const m = this.mucTieu(t, ds, 900, 2.25);
    let dx = fx, dy = 0.02, dz = fz;
    if (m) { const a = diemNham(ox, oy, oz, { x: m.b.x, z: m.b.z, vx: m.b.vx, vz: m.b.vz }); dx = a.x - ox; dy = a.y - oy; dz = a.z - oz; const L = Math.hypot(dx, dy, dz); dx /= L; dy /= L; dz /= L; }
    dx += (Math.random() - 0.5) * 0.014 * lech; dy += (Math.random() - 0.5) * 0.008 * lech; dz += (Math.random() - 0.5) * 0.014 * lech;
    const L = Math.hypot(dx, dy, dz); dx /= L; dy /= L; dz /= L;
    const x = ox + dx * 3.6, y = oy + dy * 3.6, z = oz + dz * 3.6;
    const v = PHAO.toc;
    const d = { x, y, z, vx: dx * v + b.vx * 0.5, vy: dy * v, vz: dz * v + b.vz * 0.5, chu: t.id, song: PHAO.song, st: PHAO.st * (t.bot ? 0.7 : 1) };
    this.dan.push(d);
    this.su.push(['d', t.id, Math.round(x * 10) / 10, Math.round(y * 10) / 10, Math.round(z * 10) / 10, Math.round(d.vx), Math.round(d.vy), Math.round(d.vz)]);
  }

  chayDan(dt, ds) {
    for (let i = this.dan.length - 1; i >= 0; i--) {
      const d = this.dan[i]; d.song -= dt;
      d.vy -= PHAO.roi * dt; d.x += d.vx * dt; d.y += d.vy * dt; d.z += d.vz * dt;
      let het = d.song <= 0 || d.y < 0 || this.cao(d.x, d.z) > d.y;
      if (!het) for (const o of ds) {
        if (o.id === d.chu || o.b.dead) continue;
        if (Math.abs(o.b.x - d.x) > 30 || Math.abs(o.b.z - d.z) > 30) continue;
        // kiểm tra cả đoạn đạn bay trong nhịp này (đạn nhanh 16 m mỗi nhịp)
        let trung = false;
        for (let s = 0; s <= 1 && !trung; s += 0.25) if (cachThan(o.b, d.x - d.vx * dt * s, d.y - d.vy * dt * s, d.z - d.vz * dt * s) < 3.2) trung = true;
        if (trung) { this.trung(o, d.st, this.tau.get(d.chu), d.x, d.y, d.z); this.su.push(['h', Math.round(d.x), Math.round(d.y), Math.round(d.z)]); het = true; break; }
      }
      if (het) this.dan.splice(i, 1);
    }
  }

  trung(o, st, ke, x, y, z) {
    const b = o.b; if (b.dead) return;
    if (o.bv > 0 && ke) return;     // vừa hồi sinh: được che chắn 3 giây (đến khi tự bắn)
    b.hp -= st; o.yenT = 0;
    if (ke && ke !== o) o.keCuoi = ke.id;
    if (b.hp <= 0) {
      b.hp = 0; b.dead = true; b.deadT = 0; o.chim++;
      const ai = this.tau.get(o.keCuoi);
      if (ai && ai !== o && this.tt === 0) ai.ha++;
      this.su.push(['k', ai && ai !== o ? ai.id : 0, o.id], ['x', Math.round(b.x), 2, Math.round(b.z), 2.2, 1]);
      o.keCuoi = 0;
    }
  }

  phongTL(t) {
    const b = t.b; if (!b || b.dead || t.tlCon <= 0 || t.tlCd > 0 || this.tt !== 0) return;
    const ds = [...this.tau.values()].filter(o => o.vao && o.b);
    const m = this.mucTieu(t, ds, 1800, 0.9);
    t.tlCon--; t.tlCd = 0.6; t.tlT = 0; t.bv = 0;
    const fx = Math.sin(b.yaw), fz = Math.cos(b.yaw), sx = fz, sz = -fx, ben = (t.tlCon % 2) ? 1 : -1;
    const x = b.x - fx * 5.5 + sx * ben * 1.7, z = b.z - fz * 5.5 + sz * ben * 1.7;
    const id = ++this.so;
    this.tl.push({ id, x, y: 3.4, z, vx: b.vx + fx * 26, vy: 8, vz: b.vz + fz * 26, chu: t.id, dich: m ? m.id : 0, song: TEN_LUA.song, hp: TEN_LUA.hp, tuoi: 0, moi: null });
    this.su.push(['p', t.id, Math.round(x), Math.round(z)]);
  }

  thaMoi(t) {
    const b = t.b; if (!b || b.dead || t.moiCon <= 0) return;
    t.moiCon--; t.moiT = 0;
    for (const s of [-1, 1]) this.moi.push({ x: b.x + Math.cos(b.yaw) * s * 6, y: 14, z: b.z - Math.sin(b.yaw) * s * 6, song: 5, chu: t.id });
    for (const m of this.tl) {
      if (m.dich !== t.id || m.moi) continue;
      if (Math.hypot(m.x - b.x, m.z - b.z) < 650 && Math.random() < 0.7) m.moi = this.moi[this.moi.length - 1 - (Math.random() < 0.5 ? 1 : 0)];
    }
    this.su.push(['f', t.id]);
  }

  chayTL(dt, ds) {
    for (let i = this.tl.length - 1; i >= 0; i--) {
      const m = this.tl[i]; m.song -= dt; m.tuoi += dt;
      const dich = m.dich ? this.tau.get(m.dich) : null;
      let v = Math.hypot(m.vx, m.vy, m.vz), hx = m.vx / v, hy = m.vy / v, hz = m.vz / v;
      if (m.tuoi > 0.6) {
        let tx, ty, tz;
        if (m.moi && m.moi.song > 0) { tx = m.moi.x; ty = m.moi.y; tz = m.moi.z; }
        else if (dich && dich.b && !dich.b.dead) {
          const d = Math.hypot(dich.b.x - m.x, dich.b.z - m.z), tt = Math.min(3, d / Math.max(v, 1));
          tx = dich.b.x + dich.b.vx * tt; tz = dich.b.z + dich.b.vz * tt; ty = d > 160 ? 6 : 2.5;
        } else { tx = m.x + hx * 100; ty = Math.max(6, m.y); tz = m.z + hz * 100; }
        let cx = tx - m.x, cy = ty - m.y, cz = tz - m.z; const L = Math.hypot(cx, cy, cz) || 1; cx /= L; cy /= L; cz /= L;
        const goc = Math.acos(clamp(hx * cx + hy * cy + hz * cz, -1, 1)), re = TEN_LUA.re * dt;
        if (goc > 1e-4) { const k = Math.min(1, re / goc); hx += (cx - hx) * k; hy += (cy - hy) * k; hz += (cz - hz) * k; const n = Math.hypot(hx, hy, hz); hx /= n; hy /= n; hz /= n; }
      }
      v = Math.min(TEN_LUA.max, v + 55 * dt);
      m.vx = hx * v; m.vy = hy * v; m.vz = hz * v;
      m.x += m.vx * dt; m.y += m.vy * dt; m.z += m.vz * dt;
      let no = m.hp <= 0 || m.song <= 0 || m.y < 0.3 || this.cao(m.x, m.z) > m.y;
      if (!no && m.moi && m.moi.song > 0 && Math.hypot(m.moi.x - m.x, m.moi.y - m.y, m.moi.z - m.z) < 6) no = true;
      if (!no) for (const o of ds) {
        if (o.id === m.chu || o.b.dead) continue;
        if (cachThan(o.b, m.x, m.y, m.z) < 3.8) { this.trung(o, TEN_LUA.st, this.tau.get(m.chu), m.x, m.y, m.z); no = true; break; }
      }
      if (no) { this.su.push(['x', Math.round(m.x), Math.round(m.y), Math.round(m.z), 1.3, m.y < 3 ? 1 : 0]); this.tl.splice(i, 1); }
    }
  }

  // pháo 6 nòng của mỗi tàu tự bắn tên lửa đang lao tới nó
  sauNong(dt, ds) {
    for (const o of ds) {
      if (o.b.dead) continue;
      for (const m of this.tl) {
        if (m.chu === o.id || m.tuoi < 1) continue;
        const d = Math.hypot(m.x - o.b.x, m.z - o.b.z);
        if (d > 320 || d < 35) continue;
        if (!o.banTL || o.banTL < this.k - 10) { o.banTL = this.k; this.su.push(['c', o.id, m.id]); }
        if (Math.random() < 1 - Math.pow(0.45, dt)) m.hp = 0;
      }
    }
  }

  // tàu máy: săn tàu gần nhất, giữ khoảng cách 250-450 m, lượn vòng, bắn khi mũi hướng tới, phóng tên lửa, thả mồi
  oc(t, ds, dt) {
    const b = t.b, n = t.nao, k = t.dk;
    n.t -= dt;
    let d = null, bd = 1e9;
    for (const o of ds) { if (o === t || o.b.dead) continue; const q = Math.hypot(o.b.x - b.x, o.b.z - b.z) * (o.bot ? 1 : 1.25) * (o.bv > 0 ? 3 : 1); if (q < bd) { bd = q; d = o; } }
    if (n.t <= 0) { n.t = 8 + Math.random() * 8; if (Math.random() < 0.4) n.chieu = -n.chieu; }
    let goc = 0, kc = 2000;
    if (d) {
      const dx = d.b.x - b.x, dz = d.b.z - b.z; kc = Math.hypot(dx, dz);
      goc = wrapAngle(Math.atan2(dx, dz) - b.yaw);
      if (kc < 260) goc = wrapAngle(goc + n.chieu * 1.6);
      else if (kc < 450) goc = wrapAngle(goc + n.chieu * 0.9);
    } else goc = wrapAngle(Math.atan2(-b.x, -150 - b.z) - b.yaw);
    const fx = Math.sin(b.yaw), fz = Math.cos(b.yaw);
    for (const s of [-1, 1]) if (this.cao(b.x + fx * 70 + fz * s * 30, b.z + fz * 70 - fx * s * 30) > -1) goc += -s * 1.4;
    if (this.cao(b.x + fx * 45, b.z + fz * 45) > -1.5) goc += 1.8;
    k.l = clamp(-goc * 1.5, -1, 1); k.g = kc > 500 ? 0.95 : 0.7; k.tt = kc > 900 && b.boostE > 0.6 ? 1 : 0;
    k.k = d ? d.id : 0;
    k.b = d && kc < 700 && (this.k + t.id * 13) % 64 < 38 && d.bv <= 0 && Math.abs(wrapAngle(Math.atan2(d.b.x - b.x, d.b.z - b.z) - b.yaw)) < 1.5 ? 1 : 0;
    if (d && kc < 1300 && kc > 250 && Math.random() < dt * 0.07) this.phongTL(t);
    for (const m of this.tl) if (m.dich === t.id && !m.moi && Math.hypot(m.x - b.x, m.z - b.z) < 450 && Math.random() < dt * 0.8) { this.thaMoi(t); break; }
  }
}
