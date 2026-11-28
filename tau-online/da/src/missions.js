import { rng } from './util.js';

// t: enemy type, n: count, site: where it is placed, obj: counts for the mission objective
export const MISSIONS = [
  { key: 'tDrill', seed: 11, isl: 4, g: [{ t: 'boat', n: 3, site: 'sea', obj: 1 }] },
  { key: 'tSmug', seed: 23, isl: 5, g: [{ t: 'boat', n: 6, site: 'sea', obj: 1 }] },
  { key: 'tCoast', seed: 37, isl: 5, g: [{ t: 'boat', n: 2, site: 'sea' }, { t: 'aa', n: 3, site: 'shore', obj: 1 }, { t: 'container', n: 2, site: 'shore', obj: 1 }] },
  { key: 'tHarbor', seed: 41, isl: 5, g: [{ t: 'cargo', n: 2, site: 'harbor', obj: 1 }, { t: 'boat', n: 3, site: 'sea', obj: 1 }, { t: 'aa', n: 1, site: 'shore' }] },
  { key: 'tRadar', seed: 53, isl: 6, g: [{ t: 'boat', n: 2, site: 'sea' }, { t: 'radar', n: 2, site: 'shore', obj: 1 }, { t: 'dish', n: 1, site: 'shore', obj: 1 }, { t: 'aa', n: 2, site: 'shore', obj: 1 }] },
  { key: 'tJets', seed: 61, isl: 5, g: [{ t: 'boat', n: 3, site: 'sea' }, { t: 'jet', n: 3, obj: 1 }, { t: 'aa', n: 1, site: 'shore' }] },
  { key: 'tFuel', seed: 71, isl: 6, g: [{ t: 'boat', n: 3, site: 'sea' }, { t: 'fuel', n: 5, site: 'shore', obj: 1 }, { t: 'aa', n: 2, site: 'shore' }] },
  { key: 'tSam', seed: 83, isl: 6, g: [{ t: 'boat', n: 3, site: 'sea' }, { t: 'sam', n: 3, site: 'shore', obj: 1 }, { t: 'radar', n: 1, site: 'shore', obj: 1 }, { t: 'jet', n: 2 }] },
  { key: 'tShip', seed: 97, isl: 6, g: [{ t: 'warship', n: 1, site: 'sea', obj: 1 }, { t: 'boat', n: 4, site: 'sea', obj: 1 }] },
  { key: 'tConvoy', seed: 101, isl: 6, g: [{ t: 'cargo', n: 3, site: 'sea', obj: 1 }, { t: 'boat', n: 4, site: 'sea' }, { t: 'aa', n: 2, site: 'shore' }, { t: 'jet', n: 2 }] },
  { key: 'tFactory', seed: 113, isl: 6, g: [{ t: 'boat', n: 3, site: 'sea' }, { t: 'bldH', n: 2, site: 'shore', obj: 1 }, { t: 'fuel', n: 3, site: 'shore', obj: 1 }, { t: 'aa', n: 3, site: 'shore' }, { t: 'sam', n: 1, site: 'shore' }, { t: 'warship', n: 1, site: 'sea' }] },
  { key: 'tFinal', seed: 127, isl: 6, g: [{ t: 'warship', n: 2, site: 'sea', obj: 1 }, { t: 'boat', n: 5, site: 'sea', obj: 1 }, { t: 'sam', n: 2, site: 'shore', obj: 1 }, { t: 'jet', n: 3 }] },
];

const OBJ_SETS = [
  [{ t: 'boat', n: 6, site: 'sea', obj: 1 }],
  [{ t: 'radar', n: 2, site: 'shore', obj: 1 }, { t: 'sam', n: 2, site: 'shore', obj: 1 }],
  [{ t: 'fuel', n: 5, site: 'shore', obj: 1 }],
  [{ t: 'jet', n: 4, obj: 1 }],
  [{ t: 'cargo', n: 2, site: 'harbor', obj: 1 }],
  [{ t: 'aa', n: 4, site: 'shore', obj: 1 }],
  [{ t: 'warship', n: 1, site: 'sea', obj: 1 }],
];

export function missionFor(level) {
  if (level <= MISSIONS.length) return MISSIONS[level - 1];
  const r = rng(level * 977 + 5), extra = Math.min(6, Math.floor((level - MISSIONS.length) / 2));
  const a = r.pick(OBJ_SETS); let b = r.pick(OBJ_SETS); if (b === a) b = OBJ_SETS[(OBJ_SETS.indexOf(a) + 3) % OBJ_SETS.length];
  const g = [...a, ...b, { t: 'aa', n: 3 + Math.floor(extra / 2), site: 'shore' }, { t: 'sam', n: 1 + Math.floor(extra / 3), site: 'shore' }, { t: 'jet', n: 2 + Math.floor(extra / 2) }, { t: 'boat', n: 2, site: 'sea' }];
  return { key: 'tPatrol', seed: level * 131 + 7, isl: 6, g };
}

export function diff(level) {
  const L = Math.min(level, 24);
  return {
    fire: Math.min(1.5, 0.5 + 0.055 * L),
    err: Math.max(0.35, 1.25 - 0.055 * L),
    hp: 1 + 0.035 * (L - 1),
    jetSpeed: 46 + Math.min(14, L * 0.8),
    jetTurn: 0.75 + Math.min(0.5, L * 0.03),
    missile: 56 + Math.min(16, L),
  };
}
