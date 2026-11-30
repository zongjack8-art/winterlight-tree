import {
  AdditiveBlending, BufferGeometry, Points, ShaderMaterial,
  type IUniform,
} from 'three';

export function particleFrame() {
  return {
    uTime: { value: 0 },
    uMorph: { value: 0 },
    uPixelScale: { value: 1 },
    uDpr: { value: 1 },
  };
}

export type ParticleFrame = ReturnType<typeof particleFrame>;

const declarations = `
  uniform float uTime, uMorph, uPixelScale, uDpr;
  varying vec3 vColor;
  varying float vOpacity, vShape;

  void placePoint(vec3 p, float size) {
    vec4 view = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * view;
    gl_PointSize = clamp(size * uPixelScale / max(-view.z, 0.45), 0.85, 112.0 * uDpr);
  }

  vec3 driftBetween(vec3 from, vec3 to, float seed) {
    vec3 p = mix(from, to, uMorph);
    float arc = sin(3.14159265 * uMorph);
    float spin = arc * (0.38 + seed * 0.16);
    p.xz = mat2(cos(spin), sin(spin), -sin(spin), cos(spin)) * p.xz;
    float phase = uTime * (0.31 + 0.25 * seed) + seed * 43.27;
    float sway = 0.027 + uMorph * 0.32;
    p += vec3(sin(phase), cos(phase * 1.37) * 0.66, cos(phase * 0.78)) * sway;
    p.y += arc * (seed - 0.3);
    return p;
  }
`;

const fragmentShader = `
  uniform float uDisplay;
  varying vec3 vColor;
  varying float vOpacity, vShape;
  #ifdef PHOTO_MOSAIC
    uniform float uMosaicBlend, uMosaicGather;
    varying vec4 vPhotoColor;
    varying vec2 vPhotoTrail;
  #endif

  void main() {
    vec2 p = gl_PointCoord * 2.0 - 1.0;
    vec2 a = abs(p);
    float d = dot(p, p);
    float edge = 1.0 - smoothstep(0.56, 1.0, d);
    float core = exp(-d * 5.5);
    float shape = core;

    if (vShape > 2.5) {
      shape = exp(-d * 3.5) * (0.56 + 0.44 * exp(-pow((sqrt(d) - 0.65) * 5.0, 2.0)));
    } else if (vShape > 1.5) {
      float ring = (sqrt(d) - 0.55) * 13.5;
      shape = exp(-d * 4.0) * 0.44 + exp(-ring * ring) * 0.38 + exp(-d * 38.0) * 0.54;
    } else if (vShape > 0.5) {
      float axes = exp(-min(a.x, a.y) * 32.0) * exp(-max(a.x, a.y) * 2.8);
      float diamond = pow(max(0.0, 1.0 - a.x - a.y), 3.1);
      shape = core * 0.22 + diamond * 0.31 + axes * 0.65;
    }

    float alpha = edge * shape * vOpacity * uDisplay;
    #ifdef PHOTO_MOSAIC
      float blend = max(uMosaicBlend, uMosaicGather);
      float trailAmount = min(1.0, length(vPhotoTrail));
      float disk = 1.0 - smoothstep(mix(0.60, 0.32, trailAmount), mix(1.0, 0.74, trailAmount), d);
      float trail = 0.0;
      if (trailAmount > 0.01) {
        vec2 axis = vPhotoTrail / trailAmount;
        float along = dot(p, axis);
        float across = dot(p, vec2(-axis.y, axis.x));
        trail = 0.26 * exp(-19.0 * across * across) * smoothstep(0.06, 0.43, along)
          * (1.0 - smoothstep(0.59, 1.0, along)) * trailAmount;
      }
      float pixelAlpha = max(disk, trail) * vPhotoColor.a;
      float coverage = mix(alpha, pixelAlpha, blend);
      if (coverage < 0.002) discard;
      vec3 light = mix(vColor * alpha, vPhotoColor.rgb * pixelAlpha, blend);
      gl_FragColor = vec4(light, coverage * min(1.0, blend * 1.7));
    #else
      if (alpha < 0.002) discard;
      gl_FragColor = vec4(vColor, alpha);
    #endif
  }
`;

export function particlePoints(
  geometry: BufferGeometry,
  frame: ParticleFrame,
  uniforms: Record<string, IUniform>,
  vertex: string,
  renderOrder = 0,
) {
  const material = new ShaderMaterial({
    uniforms: { ...frame, uDisplay: { value: 1 }, ...uniforms },
    vertexShader: declarations + vertex,
    fragmentShader,
    transparent: true,
    blending: AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
  });
  const points = new Points(geometry, material);
  points.frustumCulled = false;
  points.renderOrder = renderOrder;
  return points;
}
