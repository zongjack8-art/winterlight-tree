import {
  BufferAttribute, BufferGeometry, Group, Mesh, MeshBasicMaterial, Vector3,
} from 'three';
import { particlePoints, type ParticleFrame } from './particleMaterial';
import { driftBetween, seeded, TAU, TOPPER_Y } from './sceneMath';
import type { Palette } from './themes';

function facetedStar() {
  const shape = Array.from({ length: 10 }, (_, i) => {
    const angle = Math.PI / 2 - i * TAU / 10;
    const radius = i % 2 === 0 ? 0.64 : 0.278;
    return [Math.cos(angle) * radius, Math.sin(angle) * radius, 0];
  });
  const positions: number[] = [];
  const colors: number[] = [];
  const lights = [1.0, 0.46, 0.93, 0.59, 0.76, 0.39, 0.87, 0.52, 1.05, 0.69];
  for (let i = 0; i < 10; i++) {
    const next = (i + 1) % 10;
    positions.push(0, 0, 0.197, ...shape[next], ...shape[i]);
    positions.push(0, 0, -0.157, ...shape[i], ...shape[next]);
    const shade = lights[i];
    for (let j = 0; j < 6; j++) {
      const light = shade * (j % 3 === 0 ? 1.10 : 0.92) * (j < 3 ? 1 : 0.73);
      colors.push(light, light, light * 0.84);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
  geometry.setAttribute('color', new BufferAttribute(new Float32Array(colors), 3));
  return geometry;
}

export function createTopper(frame: ParticleFrame, palette: Palette) {
  const group = new Group();
  const tree = new Vector3(0, TOPPER_Y, 0);
  const nebula = new Vector3(4.9, 6.58, -1.56);
  const material = new MeshBasicMaterial({ vertexColors: true, toneMapped: false });
  const star = new Mesh(facetedStar(), material);
  group.add(star);

  const random = seeded(12335);
  const count = 118;
  const positions = new Float32Array(count * 3);
  const traits = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const angle = random() * TAU;
    const orbit = 0.64 + Math.pow(random(), 1.6) * 0.65;
    positions.set([Math.cos(angle) * orbit, (random() - 0.5) * 0.5, Math.sin(angle) * orbit], i * 3);
    traits.set([0.021 + random() * 0.055, random(), 0], i * 3);
  }
  positions.set([0, 0, 0, 0, 0, 0], 0);
  traits.set([2.58, 0.5, 1, 1.62, 0.7, 2], 0);
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(positions, 3));
  geometry.setAttribute('aOrbit', new BufferAttribute(traits, 3));
  const dust = particlePoints(geometry, frame, {
    uStar: { value: palette.star },
    uTips: { value: palette.ribbonTip },
  }, `
    uniform vec3 uStar, uTips;
    attribute vec3 aOrbit;

    void main() {
      float seed = aOrbit.y;
      float halo = step(0.5, aOrbit.z);
      float flare = step(1.5, aOrbit.z);
      float spin = uTime * (0.47 + seed * 0.37);
      vec3 p = position;
      p.xz = mat2(cos(spin), sin(spin), -sin(spin), cos(spin)) * p.xz;
      p.y += (sin(uTime + seed * 81.0) * 0.097 + p.x * 0.26) * (1.0 - halo);
      float shimmer = 0.5 + 0.5 * sin(uTime * 2.35 + seed * 91.0);
      vColor = mix(uStar, uTips, seed * (1.0 - halo)) * (0.7 + shimmer * 0.83 + flare * 0.37);
      vOpacity = mix(0.20 + shimmer * 0.57, 0.22 + shimmer * 0.06, halo);
      vShape = max(step(0.96, seed), flare);
      placePoint(p, aOrbit.x * (1.0 + shimmer * 0.11));
    }
  `, 5);
  dust.material.depthTest = false;
  group.add(dust);

  function update(time: number, morph: number, relativeYaw: number, visibility: number) {
    driftBetween(group.position, tree, nebula, 0.56, time, morph);
    star.rotation.set(Math.sin(time * 0.76) * 0.12, relativeYaw + Math.sin(time * 0.63) * 0.37, 0.026 * Math.cos(time));
    group.visible = visibility > 0;
    group.scale.setScalar((1 - morph * 0.21) * visibility);
    dust.material.uniforms.uDisplay.value = visibility;
    material.color.copy(palette.star).multiplyScalar(1.47 + Math.sin(time * 1.4) * 0.15);
  }

  return { group, update };
}
