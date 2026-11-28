// Pure terrain math shared by the game (world.js) and the online server: islands, coasts, home base, heights.
import { fbm, noise2, rng, smooth } from './util.js';
export const SIZE = 2600;

export function heightAt(islands, x, z) {
  let best = -26;
  for (const s of islands) {
    const dx = x - s.x, dz = z - s.z, d = Math.sqrt(dx * dx + dz * dz);
    if (d > s.r * 1.9) continue;
    const a = Math.atan2(dz, dx);
    const rr = s.r * (1 + 0.24 * noise2(Math.cos(a) * 1.6 + s.k, Math.sin(a) * 1.6 + s.k, 3) + 0.08 * noise2(x * 0.012, z * 0.012, 5));
    const t = d / rr;
    let h;
    if (t < 1) {
      const g = 1 - t * t;
      h = 1 + s.h * g * (0.55 + 0.75 * Math.max(0, fbm(x * 0.006 + s.k, z * 0.006, 11) + 0.35)) * smooth(0, 0.35, g);
      h += fbm(x * 0.03, z * 0.03, 17) * 2.2 * smooth(0, 0.3, g);
      if (s.flat) { const fx = x - s.fx, fz = z - s.fz, fd = Math.sqrt(fx * fx + fz * fz); const w = smooth(s.fr * 1.6, s.fr, fd); h = h * (1 - w) + (3 + s.h * 0.12) * w; }
    } else h = 1 - (t - 1) * 70;
    if (h > best) best = h;
  }
  if (landT(x, z) > -120) best = Math.max(best, mainlandH(x, z));
  // flat runway and apron at the home base
  const rdx = Math.max(Math.abs(x - RW.x) - RW.hw - 22, 0), rdz = Math.max(RW.z1 - 45 - z, z - RW.z0 - 45, 0);
  const adx = Math.max(APRON.x0 - x, x - APRON.x1, 0), adz = Math.max(APRON.z0 - z, z - APRON.z1, 0);
  const wr = smooth(75, 0, Math.min(Math.hypot(rdx, rdz), Math.hypot(adx, adz)));
  if (wr > 0) best = best * (1 - wr) + RW.y * wr;
  return best;
}


// mainland along the north: a wavy coast with beaches, hills and a mountain range running out to the horizon
export const COAST = -1000;
export function coastZ(x) { return COAST + 70 * noise2(x * 0.0019, 3.7, 7) + 35 * noise2(x * 0.0063, 1.3, 9); }
// how much land there is grows with the mission: north band first, wider later, then west and east coasts
export const LAND = { north: COAST, west: null, east: null };
export function setLand(level) { LAND.north = COAST + Math.min(140, (level - 1) * 14); LAND.west = level >= 4 ? -1080 + Math.min(160, (level - 4) * 20) : null; LAND.east = level >= 8 ? 1080 - Math.min(120, (level - 8) * 30) : null; }
export function landT(x, z) {
  let t = coastZ(x) - COAST + LAND.north - z;
  const fadeS = v => Math.max(0, Math.min(1, (v - 150) / 350));   // side coasts stay clear of the home base in the south
  if (LAND.west !== null) t = Math.max(t, LAND.west + 60 * noise2(z * 0.0021, 7.1, 7) - x - fadeS(z) * 900);
  if (LAND.east !== null) t = Math.max(t, x - LAND.east - 60 * noise2(z * 0.0023, 2.9, 9) - fadeS(z) * 900);
  return t;
}
export function mainlandH(x, z) {
  const t = landT(x, z);
  if (t <= 0) return Math.max(-26, 1 + t * 0.32);
  let h = 1 + smooth(0, 120, t) * (5 + 28 * Math.max(0, fbm(x * 0.0035, z * 0.0035, 31) + 0.35));
  h += smooth(220, 900, t) * 150 * Math.max(0.08, fbm(x * 0.0016 + 4, z * 0.0016, 37) + 0.3);
  h += fbm(x * 0.03, z * 0.03, 17) * 2.2 * smooth(0, 60, t);
  return h;
}
export const RW = { x: 0, z1: 330, z0: 970, hw: 18, y: 3.2 };
export const APRON = { x0: 30, x1: 120, z0: 520, z1: 760 };
export const START = { x: 0, y: 55, z: RW.z0 - 30 }, CENTER = { x: 0, z: -150 }, ZONE = 2000;
export const HOME = [{ x: 0, z: 410, r: 175, h: 9, k: 3 }, { x: 10, z: 640, r: 215, h: 10, k: 7 }, { x: -5, z: 890, r: 200, h: 9, k: 11 }, { x: 175, z: 650, r: 150, h: 28, k: 13 }, { x: -170, z: 760, r: 120, h: 22, k: 17 }];
export function onRunway(x, z, m = 0) { return Math.abs(x - RW.x) < RW.hw + m && z > RW.z1 - m && z < RW.z0 + m; }
export function makeIslands(seed, count) {
  const r = rng(seed);
  const list = [{ x: r.range(-80, 80), z: r.range(-260, -120), r: r.range(240, 290), h: r.range(26, 36), k: r() * 50 }];
  let guard = 0;
  while (list.length < count && guard++ < 400) {
    const a = r() * Math.PI * 2, d = r.range(380, 900);
    const s = { x: Math.cos(a) * d, z: Math.sin(a) * d - 150, r: r.range(110, 210), h: r.range(14, 34), k: r() * 50 };
    const dzs = Math.max(250 - s.z, s.z - 1080, 0), dsg = Math.hypot(s.x, dzs);
    if (dsg < s.r + 230) continue;
    if (landT(s.x, s.z) > -s.r * 1.4 - 120) continue;
    if (list.every(o => Math.hypot(o.x - s.x, o.z - s.z) > o.r + s.r + 90)) list.push(s);
  }
  // small islets scattered around (scenery)
  const i0 = list[0]; guard = 0; let n = 0;
  while (n < 7 && guard++ < 600) {
    const a = r() * Math.PI * 2, d = r.range(520, 1180);
    const s = { x: Math.cos(a) * d, z: Math.sin(a) * d - 150, r: r.range(45, 105), h: r.range(6, 20), k: r() * 50 };
    const dzs = Math.max(250 - s.z, s.z - 1080, 0);
    if (Math.hypot(s.x, dzs) < s.r + 200 || landT(s.x, s.z) > -s.r * 1.3 - 100 || Math.abs(s.x) > 1180 || s.z > 1180) continue;
    if (Math.hypot(s.x - i0.x, s.z - i0.z) < i0.r * 2.35 + s.r) continue;
    if (list.every(o => Math.hypot(o.x - s.x, o.z - s.z) > o.r + s.r + 70)) { list.push(s); n++; }
  }
  return list;
}
