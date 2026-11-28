// Luật chơi online dùng chung cho máy chủ (Cloudflare) và trò chơi: bản đồ, thông số tàu, vật lý tàu, vũ khí, trúng đạn.
// Không dùng three.js để máy chủ chạy được.
import { makeIslands, HOME, setLand, heightAt } from './dia_hinh.js';
import { missionFor } from './missions.js';
import { rng, clamp, wrapAngle } from './util.js';

export const BAN_DO = 5;                 // dùng bản đồ của nhiệm vụ 5: bờ biển bắc, bờ tây, 6 đảo lớn nhỏ
export const NHIP = 20;                  // máy chủ tính 20 lần mỗi giây
export const TRAN = 300;                 // một trận 5 phút
export const NGHI = 10;                  // nghỉ 10 giây giữa hai trận
export const HOI_SINH = 3.5;             // chìm rồi 3,5 giây sau hồi sinh
export const TOI_DA = 8;                 // tối đa 8 tàu mỗi phòng
export const IT_NHAT = 4;                // ít người thì có tàu máy cho đủ 4 tàu
export const MAU = 200;
export const TAU = {
  falcon: { spd: 1, turn: 1, hp: 0 },
  viper: { spd: 1.08, turn: 1.12, hp: -15 },
  thunder: { spd: 0.95, turn: 0.94, hp: 40 },
};
export const PHAO = { nhip: 8.5, toc: 320, roi: 0, st: 8.5, song: 1.6 };   // đạn bay thẳng như bản chơi đơn
export const TEN_LUA = { so: 4, nap: 12, st: 55, max: 150, re: 1.6, song: 9, hp: 4 };
export const MOI = { so: 3, nap: 10 };

// đảo, bờ biển: giống hệt cách trò chơi dựng nhiệm vụ BAN_DO
export function dungBanDo() {
  const def = missionFor(BAN_DO), r = rng(def.seed * 3 + 1);
  const isl = makeIslands(def.seed, def.isl), i0 = isl[0];
  const ba = r() * Math.PI * 2;
  i0.flat = true; i0.fr = 72; i0.fx = i0.x + Math.cos(ba) * i0.r * 0.22; i0.fz = i0.z + Math.sin(ba) * i0.r * 0.22;
  setLand(BAN_DO);
  const ds = isl.concat(HOME);
  return { islands: ds, cao: (x, z) => heightAt(ds, x, z) };
}

export function tauMoi(loai) {
  const S = TAU[loai] || TAU.falcon;
  return { x: 0, z: 0, yaw: 0, vx: 0, vz: 0, speed: 0, thr: 0, steer: 0, tYaw: 0, boostE: 1, boost: false, bumpT: 0,
    hp: MAU + S.hp, maxHp: MAU + S.hp, dead: false, deadT: 0, loai };
}

// một bước vật lý tàu, y như boat.js updatePlayer (ga g: -0.35..1, lái l: -1..1, tt: tăng tốc). Trả về sát thương do đâm bờ.
export function buocTau(b, g, l, tt, dt, cao) {
  const S = TAU[b.loai] || TAU.falcon;
  b.thr = clamp(g, -0.35, 1);
  const tang = !!tt && b.boostE > 0.02 && b.thr > 0.3;
  b.boostE = clamp(b.boostE + (tang ? -0.25 : 0.12) * dt, 0, 1); b.boost = tang;
  const vmax = 21 * S.spd * (tang ? 1.4 : 1), muc = b.thr * vmax;
  const acc = muc > b.speed ? 4.2 * (tang ? 1.8 : 1) : (b.thr < 0 ? 5 : 2.6);
  b.speed += clamp(muc - b.speed, -acc * dt, acc * dt);
  b.steer += (clamp(l, -1, 1) - b.steer) * (1 - Math.exp(-5 * dt));
  const sf = clamp(Math.abs(b.speed) / 7, 0.15, 1) * (1 - 0.3 * clamp(b.speed / 30, 0, 1)) * Math.sign(b.speed || 1);
  b.tYaw += (-b.steer * 0.62 * S.turn * sf - b.tYaw) * (1 - Math.exp(-3 * dt));
  b.yaw = wrapAngle(b.yaw + b.tYaw * dt);
  const fx = Math.sin(b.yaw), fz = Math.cos(b.yaw), k = 1 - Math.exp(-2.2 * dt);
  b.vx += (fx * b.speed - b.vx) * k; b.vz += (fz * b.speed - b.vz) * k;
  let st = 0;
  b.bumpT -= dt;
  const sg = Math.sign(b.speed || 1), mx = b.x + fx * 13 * sg + b.vx * 0.1, mz = b.z + fz * 13 * sg + b.vz * 0.1;
  if (cao(mx, mz) > -0.6) {
    if (Math.abs(b.speed) > 9 && b.bumpT <= 0) { st = (Math.abs(b.speed) - 9) * 0.8; b.bumpT = 1.5; }
    b.speed *= -0.25; b.vx *= -0.3; b.vz *= -0.3;
  }
  b.x += b.vx * dt; b.z += b.vz * dt;
  const R = Math.hypot(b.x, b.z + 150);
  if (R > 1900) { b.x *= 1900 / R; b.z = (b.z + 150) * 1900 / R - 150; }
  return st;
}

// khoảng cách từ điểm (x, y, z) tới thân tàu (đoạn thẳng mũi - đuôi dài 22 m, cao 0..6 m)
export function cachThan(b, x, y, z) {
  const fx = Math.sin(b.yaw), fz = Math.cos(b.yaw);
  const t = clamp((x - b.x) * fx + (z - b.z) * fz, -11, 11);
  const dx = x - (b.x + fx * t), dz = z - (b.z + fz * t), dy = y < 0 ? -y : y > 6 ? y - 6 : 0;
  return Math.sqrt(dx * dx + dz * dz + dy * dy);
}

// điểm nhắm có tính đường đạn rơi và tàu đích đang chạy
export function diemNham(ox, oy, oz, d) {
  const dist = Math.hypot(d.x - ox, d.z - oz), t = dist / PHAO.toc;
  return { x: d.x + d.vx * t, y: 2.2 + 0.5 * PHAO.roi * t * t, z: d.z + d.vz * t };
}

// chỗ hồi sinh: mặt nước rộng, xa các tàu khác
export function choHoiSinh(cao, khac, rand = Math.random) {
  let tot = null, xa = -1;
  for (let i = 0; i < 40; i++) {
    const a = rand() * Math.PI * 2, r = 300 + rand() * 1300, x = Math.cos(a) * r, z = Math.sin(a) * r - 150;
    let ok = true;
    for (let k = 0; k < 8 && ok; k++) { const b = k * 0.785; if (cao(x + Math.cos(b) * 45, z + Math.sin(b) * 45) > -4) ok = false; }
    if (!ok) continue;
    let gan = 1e9; for (const o of khac) gan = Math.min(gan, Math.hypot(o.x - x, o.z - z));
    if (gan > xa) { xa = gan; tot = { x, z }; }
    if (gan > 600) break;
  }
  return tot || { x: 0, z: -150 };
}
