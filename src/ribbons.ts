import { BufferAttribute, BufferGeometry, Vector3 } from 'three';
import { particlePoints, type ParticleFrame } from './particleMaterial';
import { seeded, sampleNebula, TREE_BASE, TREE_HEIGHT, TREE_RADIUS } from './sceneMath';
import type { Palette } from './themes';

const PER_RIBBON = 1_500;

export function createRibbons(frame: ParticleFrame, palette: Palette) {
  const count = PER_RIBBON * 2;
  const random = seeded(91824);
  const nebula = new Float32Array(count * 3);
  const params = new Float32Array(count * 4);
  const p = new Vector3();

  for (let i = 0; i < count; i++) {
    const band = i < PER_RIBBON ? 0 : 1;
    const seed = random();
    params.set([(i % PER_RIBBON + random()) / PER_RIBBON, band, seed, random() - random()], i * 4);
    sampleNebula(random, p, 0.73 + random() * 0.3).toArray(nebula, i * 3);
  }

  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(nebula, 3));
  geometry.setAttribute('aRibbon', new BufferAttribute(params, 4));
  return particlePoints(geometry, frame, {
    uRibbon: { value: palette.ribbon },
    uRibbonTip: { value: palette.ribbonTip },
  }, `
    uniform vec3 uRibbon, uRibbonTip;
    attribute vec4 aRibbon;

    void main() {
      float band = aRibbon.y;
      float seed = aRibbon.z;
      float width = aRibbon.w;
      float t = fract(aRibbon.x + uTime * (0.020 + band * 0.003));
      float angle = t * 19.70 + band * 3.14159 + sin(t * 13.4) * 0.12 + width * 0.058 + 0.40;
      float radius = ${TREE_RADIUS.toFixed(2)} * pow(max(0.008, 1.0 - t), 0.89) * (1.00 - band * 0.040);
      radius += 0.205 - t * 0.08 + width * (0.155 - t * 0.070);
      float height = ${TREE_BASE.toFixed(2)} + t * ${TREE_HEIGHT.toFixed(2)} + width * (0.187 - t * 0.077);
      height += sin(angle * 1.6 + band) * 0.074;
      vec3 spiral = vec3(radius * cos(angle), height, radius * sin(angle));
      vec3 point = driftBetween(spiral, position, seed);

      vec4 view = modelViewMatrix * vec4(spiral, 1.0);
      vec4 axis = modelViewMatrix * vec4(0.0, height, 0.0, 1.0);
      float nearSide = smoothstep(-0.46, 0.70, (view.z - axis.z) / max(0.25, radius));
      float crest = pow(0.5 + 0.5 * sin(t * 57.0 - uTime * 2.9 + band * 1.5), 5.0);
      float ends = smoothstep(0.0, 0.048, t) * (1.0 - smoothstep(0.92, 1.0, t));
      float glint = step(0.984, seed);
      float filament = 1.0 - smoothstep(0.1, 0.96, abs(width));
      vec3 color = mix(uRibbon, uRibbonTip, seed * 0.34 + crest * 0.26 + band * 0.12);
      vColor = color * (0.63 + crest * 1.14 + glint * 2.04 + filament * 0.59);
      vOpacity = mix(ends * mix(0.095, 0.96, nearSide), 0.45, uMorph)
        * (0.38 + seed * 0.32 + filament * 0.25) * (1.0 - band * 0.13);
      vShape = glint;
      float size = (0.034 + seed * seed * 0.068 + glint * 0.117) * (1.0 - band * 0.10);
      placePoint(point, size * (1.0 + crest * 0.23 + uMorph * 0.26));
    }
  `, 3);
}
