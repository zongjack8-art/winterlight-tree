import { BufferAttribute, BufferGeometry, Vector3 } from 'three';
import { particlePoints, type ParticleFrame } from './particleMaterial';
import { mosaicPosition } from './photoMosaicShader';
import { sampleFir, sampleNebula, seeded, TREE_HEIGHT } from './sceneMath';
import type { Palette } from './themes';

const LEAVES = 14_000;
const CORE = 700;

export function createTreeParticles(frame: ParticleFrame, palette: Palette) {
  const count = LEAVES + CORE;
  const from = new Float32Array(count * 3);
  const to = new Float32Array(count * 3);
  const traits = new Float32Array(count * 4);
  const random = seeded(201224);
  const point = new Vector3();

  for (let i = 0; i < count; i++) {
    const inner = i >= LEAVES;
    sampleFir(random, inner, point).toArray(from, i * 3);
    const height = point.y / TREE_HEIGHT;
    const reach = Math.hypot(point.x, point.z);
    const seed = random();
    const glint = !inner && seed > 0.973;
    const tone = random() * 0.76 + height * 0.10 + Math.min(0.16, reach * 0.048);
    const size = glint ? 0.093 + random() * 0.135 : 0.024 + Math.pow(random(), 2.1) * 0.073;

    sampleNebula(random, point).toArray(to, i * 3);
    traits.set([size, seed, tone, inner ? 2 : Number(glint)], i * 4);
  }

  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(from, 3));
  geometry.setAttribute('aNebula', new BufferAttribute(to, 3));
  geometry.setAttribute('aTraits', new BufferAttribute(traits, 4));
  return particlePoints(geometry, frame, {
    uFirDark: { value: palette.firDark },
    uFir: { value: palette.fir },
    uFirTip: { value: palette.firTip },
    uCore: { value: palette.core },
  }, `
    uniform vec3 uFirDark, uFir, uFirTip, uCore;
    attribute vec3 aNebula;
    attribute vec4 aTraits;
    #ifdef PHOTO_MOSAIC
      ${mosaicPosition}
    #endif

    void main() {
      float seed = aTraits.y;
      float tone = aTraits.z;
      float star = step(0.5, aTraits.w) * (1.0 - step(1.5, aTraits.w));
      float inner = step(1.5, aTraits.w);
      float wink = sin(uTime * (0.67 + seed * 1.9) + seed * 95.0);
      float gleam = pow(0.5 + 0.5 * wink, 7.0);
      vec3 color = mix(uFirDark, uFir, smoothstep(0.08, 0.71, tone));
      color = mix(color, uFirTip, smoothstep(0.58, 0.98, tone) * 0.75);
      color = mix(color, uCore, inner * 0.92);
      color = mix(color, mix(uFirTip, uCore, seed - 0.61), star * 0.86);
      vColor = color * (0.73 + tone * 0.73 + star * (0.58 + 3.3 * gleam));
      vOpacity = mix(0.66 + wink * 0.14, 0.21 + wink * 0.08, inner) - star * 0.09 + uMorph * 0.055;
      vShape = star;
      vec3 point = driftBetween(position, aNebula, seed);
      placePoint(point, aTraits.x * (1.0 + wink * 0.12 + uMorph * 0.19));
      #ifdef PHOTO_MOSAIC
        placeMosaic(point, seed, wink);
      #endif
    }
  `, 2);
}
