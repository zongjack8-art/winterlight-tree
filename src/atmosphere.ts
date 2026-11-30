import {
  AdditiveBlending, BufferAttribute, BufferGeometry, Group, Mesh, PlaneGeometry, ShaderMaterial,
  Vector2,
} from 'three';
import { particlePoints, type ParticleFrame } from './particleMaterial';
import { seeded, TAU } from './sceneMath';
import type { Palette } from './themes';

export function createSky(frame: ParticleFrame, palette: Palette) {
  const framing = new Vector2(1, 0.44);
  const material = new ShaderMaterial({
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
    uniforms: {
      uBackdrop: { value: palette.background },
      uHaze: { value: palette.haze },
      uFloor: { value: palette.floor },
      uFraming: { value: framing },
      uMorph: frame.uMorph,
      uTime: frame.uTime,
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = vec4(position.xy, 0.999, 1.0);
      }
    `,
    fragmentShader: `
      varying vec2 vUv;
      uniform vec3 uBackdrop, uHaze, uFloor;
      uniform vec2 uFraming;
      uniform float uMorph, uTime;

      float hash(vec2 p) {
        p = fract(p * vec2(0.1031, 0.11369));
        p += dot(p, p.yx + 19.19);
        return fract((p.x + p.y) * p.x);
      }

      float mist(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
          mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
      }

      void main() {
        vec2 p = (vUv - vec2(0.5, uFraming.y)) * vec2(uFraming.x, 1.0);
        vec2 cloud = p * vec2(2.6 - 1.2 * uMorph, 2.9);
        float light = exp(-dot(cloud, cloud) * 1.35);
        float texture = mist(p * 7.0 + vec2(uTime * 0.018, 7.6));
        texture = texture * 0.66 + mist(p * 15.0 - vec2(15.0, uTime * 0.026)) * 0.34;
        float valley = exp(-pow(p.y * 10.0 + 2.42, 2.0)) * exp(-p.x * p.x * 7.0);
        float edge = clamp(1.03 - dot(p * vec2(0.92, 0.96), p * vec2(0.92, 0.96)), 0.32, 1.0);
        vec3 color = uBackdrop * (1.72 + light * 0.7) * edge;
        color += uHaze * light * (0.35 + texture * 0.35 + uMorph * texture * 0.62);
        color += uFloor * valley * (0.009 + 0.009 * texture) * (1.0 - 0.68 * uMorph);
        color *= 0.97 + hash(gl_FragCoord.xy) * 0.06;
        gl_FragColor = vec4(color, 1.0);
      }
    `,
  });
  const mesh = new Mesh(new PlaneGeometry(2, 2), material);
  mesh.frustumCulled = false;
  mesh.renderOrder = -30;
  return { mesh, framing };
}

export function createAtmosphere(frame: ParticleFrame, palette: Palette) {
  const group = new Group();
  const display = { value: 1 };
  const random = seeded(60391);
  const starCount = 1_050;
  const snowCount = 490;
  const bokehCount = 27;
  const count = starCount + snowCount + bokehCount;
  const positions = new Float32Array(count * 3);
  const params = new Float32Array(count * 3);

  for (let i = 0; i < count; i++) {
    const angle = random() * TAU;
    if (i < starCount) {
      const radius = 17 + random() * 23;
      positions.set([Math.cos(angle) * radius, -5.5 + random() * 27, Math.sin(angle) * radius], i * 3);
      params.set([0, random(), 0.055 + random() * 0.09], i * 3);
    } else if (i < starCount + snowCount) {
      const radius = 3 + 17 * Math.sqrt(random());
      positions.set([Math.cos(angle) * radius, random() * 17, Math.sin(angle) * radius], i * 3);
      params.set([1, random(), 0.019 + Math.pow(random(), 3) * 0.077], i * 3);
    } else {
      const radius = 8 + 14 * random();
      positions.set([Math.cos(angle) * radius, 0.3 + random() * 12, Math.sin(angle) * radius], i * 3);
      params.set([2, random(), 0.22 + random() * 0.65], i * 3);
    }
  }

  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(positions, 3));
  geometry.setAttribute('aAtmosphere', new BufferAttribute(params, 3));
  group.add(particlePoints(geometry, frame, {
    uSnow: { value: palette.snow },
    uBokeh: { value: palette.ribbon },
    uDisplay: display,
  }, `
    uniform vec3 uSnow, uBokeh;
    attribute vec3 aAtmosphere;

    void main() {
      float mode = aAtmosphere.x;
      float seed = aAtmosphere.y;
      float snow = step(0.5, mode);
      float bokeh = step(1.5, mode);
      float phase = seed * 62.82 + uTime * (0.27 + seed * 0.92);
      float wink = sin(phase);
      vec3 p = position;
      p.x += snow * sin(phase * 0.79) * (0.28 + bokeh * 0.58);
      p.z += snow * cos(phase * 0.44) * 0.32;
      float falling = mod(p.y - uTime * (0.18 + seed * 0.45), 17.0);
      p.y = mix(p.y, falling - 2.0, snow * (1.0 - bokeh)) + bokeh * wink * 0.40;
      float fade = smoothstep(0.0, 0.8, falling) * (1.0 - smoothstep(15.9, 17.0, falling));
      fade = mix(1.0, fade, snow * (1.0 - bokeh));
      vec4 view = modelViewMatrix * vec4(p, 1.0);
      fade *= smoothstep(1.1, 4.3, -view.z);
      vColor = mix(uSnow, uBokeh, bokeh * (0.53 + seed * 0.37));
      vOpacity = mix(0.17 + seed * 0.20, 0.18 + seed * 0.18, snow) * (0.76 + wink * 0.24) * fade;
      vOpacity = mix(vOpacity, (0.028 + seed * 0.046) * fade, bokeh);
      vShape = mix(step(0.975, seed), 3.0, bokeh);
      placePoint(p, aAtmosphere.z);
    }
  `, -2));
  return { group, display };
}

export function createStardustFloor(frame: ParticleFrame, palette: Palette) {
  const group = new Group();
  const display = { value: 1 };
  const random = seeded(12242);
  const count = 1_740;
  const positions = new Float32Array(count * 3);
  const traits = new Float32Array(count * 2);
  const rings = [1.76, 2.58, 3.38, 4.05, 4.67];
  for (let i = 0; i < count; i++) {
    const ring = rings[i % rings.length];
    const radius = i < 390 ? Math.sqrt(random()) * 5.38 : ring + (random() - random()) * 0.42;
    const angle = random() * TAU;
    const lift = Math.pow(random(), 7) * 0.37 + Math.sin(angle * 3.5 + ring) * 0.09 - 0.10;
    positions.set([Math.cos(angle) * radius, lift, Math.sin(angle) * radius], i * 3);
    traits.set([0.024 + Math.pow(random(), 2.4) * 0.105, random()], i * 2);
  }

  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(positions, 3));
  geometry.setAttribute('aDust', new BufferAttribute(traits, 2));
  group.add(particlePoints(geometry, frame, {
    uFloor: { value: palette.floor },
    uTips: { value: palette.ribbonTip },
    uDisplay: display,
  }, `
    uniform vec3 uFloor, uTips;
    attribute vec2 aDust;

    void main() {
      float seed = aDust.y;
      float angle = uTime * (0.055 + length(position.xz) * 0.009);
      vec3 p = position;
      p.xz = mat2(cos(angle), sin(angle), -sin(angle), cos(angle)) * p.xz;
      p.xz *= 1.0 + uMorph * 0.34;
      p.y += sin(uTime * 0.68 + seed * 23.0) * 0.053;
      float wave = 0.5 + 0.5 * sin(uTime * 1.6 - length(p.xz) * 4.0 + seed * 3.0);
      vShape = step(0.978, seed);
      vColor = mix(uFloor, uTips, seed * seed * 0.66) * (0.70 + vShape * 1.6);
      vOpacity = (0.22 + seed * 0.36) * (0.49 + wave * 0.51) * (1.0 - uMorph * 0.73);
      placePoint(p, aDust.x + vShape * 0.105);
    }
  `, 1));

  const plane = new Mesh(new PlaneGeometry(12.0, 12.0), new ShaderMaterial({
    depthWrite: false,
    transparent: true,
    blending: AdditiveBlending,
    toneMapped: false,
    uniforms: {
      uTint: { value: palette.floor },
      uTime: frame.uTime,
      uMorph: frame.uMorph,
      uDisplay: display,
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      varying vec2 vUv;
      uniform vec3 uTint;
      uniform float uTime, uMorph, uDisplay;

      void main() {
        vec2 p = (vUv - 0.5) * 2.0;
        float d = length(p);
        float arc = atan(p.y, p.x);
        float wave = 0.5 + 0.5 * sin(arc * 2.0 + uTime * 0.34 - d * 16.0);
        float lines = pow(0.5 + 0.5 * cos((d - 0.06) * 48.0), 31.0);
        float ring = lines * (0.21 + 0.79 * wave) * smoothstep(0.24, 0.38, d);
        float falloff = 1.0 - smoothstep(0.56, 0.95, d);
        float pool = exp(-d * d * 8.0) * 0.083;
        gl_FragColor = vec4(uTint, (pool + ring * 0.115) * falloff * (1.0 - uMorph * 0.88) * uDisplay);
      }
    `,
  }));
  plane.position.y = -0.20;
  plane.rotation.x = -Math.PI / 2;
  plane.renderOrder = 0;
  group.add(plane);
  return { group, display };
}
