import { Vector3 } from 'three';

export const TAU = Math.PI * 2;
export const TREE_BASE = 0.43;
export const TREE_HEIGHT = 7.85;
export const TREE_RADIUS = 3.62;
export const TOPPER_Y = 8.69;
export const TREE_CENTER = 4.44;

const TIER_HEIGHTS = [0.028, 0.133, 0.243, 0.354, 0.465, 0.574, 0.68, 0.783, 0.881];
const TIER_DENSITY = [0.174, 0.335, 0.482, 0.613, 0.727, 0.824, 0.902, 0.96, 1];

export type Random = () => number;

export function seeded(seed: number): Random {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let n = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    n ^= n + Math.imul(n ^ (n >>> 7), 61 | n);
    return ((n ^ (n >>> 14)) >>> 0) / 4294967296;
  };
}

export function crownRadius(height: number) {
  return TREE_RADIUS * Math.pow(Math.max(0.007, 1 - height), 0.88);
}

export function branchTip(random: Random, tier: number, angle: number, reach: number, out: Vector3) {
  const height = TIER_HEIGHTS[tier];
  const spokes = 15 - tier;
  const branch = Math.cos(angle * spokes + tier * 1.74);
  const canopy = 0.95 + branch * 0.11 + Math.sin(angle * 3 + tier * 0.83) * 0.042;
  const radius = crownRadius(height) * reach * canopy;
  const shelf = (0.55 * (1 - reach) - 0.29 * reach * reach) * (1 - height * 0.53);
  const droop = shelf + Math.sin(angle * 4.5 + tier) * 0.075 * reach;
  return out.set(
    Math.cos(angle) * radius,
    TREE_BASE + height * TREE_HEIGHT + droop + (random() - 0.5) * (0.30 - height * 0.14),
    Math.sin(angle) * radius,
  );
}

export function sampleFir(random: Random, inner: boolean, out: Vector3) {
  const roll = random();
  const tier = TIER_DENSITY.findIndex(end => roll < end);
  const angle = random() * TAU;
  if (inner || random() < 0.22) {
    const height = Math.pow(random(), 1.41);
    const radius = crownRadius(height) * Math.pow(random(), 0.55) * (inner ? 0.44 : 0.88);
    return out.set(Math.cos(angle) * radius, TREE_BASE + height * TREE_HEIGHT, Math.sin(angle) * radius);
  }
  return branchTip(random, tier, angle, 0.22 + 0.83 * Math.pow(random(), 0.65), out);
}

export function sampleNebula(random: Random, out: Vector3, fraction = 1) {
  const radius = (0.66 + 11.8 * Math.sqrt(random())) * fraction;
  const arm = Math.floor(random() * 3);
  const angle = arm * TAU / 3 + radius * 0.38 + (random() - 0.5) * (random() < 0.65 ? 1.28 : TAU);
  const side = Math.cos(angle) * radius;
  const depth = Math.sin(angle) * radius * 0.89;
  const thickness = random() < 0.21 ? 6.7 : 2.3 + radius * 0.29;
  const height = (random() + random() - 1) * thickness + side * 0.29;
  return out.set(side, TREE_CENTER + height + Math.sin(angle + radius) * 0.82, depth);
}

export function driftBetween(
  out: Vector3, from: Vector3, to: Vector3, seed: number, time: number, morph: number,
) {
  out.lerpVectors(from, to, morph);
  const spin = Math.sin(Math.PI * morph) * (0.38 + seed * 0.16);
  const x = out.x;
  out.x = Math.cos(spin) * x - Math.sin(spin) * out.z;
  out.z = Math.sin(spin) * x + Math.cos(spin) * out.z;
  const phase = time * (0.31 + 0.25 * seed) + seed * 43.27;
  const sway = 0.027 + morph * 0.32;
  out.x += Math.sin(phase) * sway;
  out.y += Math.cos(phase * 1.37) * sway * 0.66 + Math.sin(Math.PI * morph) * (seed - 0.3);
  out.z += Math.cos(phase * 0.78) * sway;
  return out;
}
