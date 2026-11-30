const PHOTO_DEPTH = '11.0';

const photoGrade = `
  vec3 gradePhoto(vec3 srgb) {
    float luma = dot(srgb, vec3(0.2126, 0.7152, 0.0722));
    float lift = (pow(luma, 0.77) - luma) * 0.96 + 0.044 * (1.0 - smoothstep(0.02, 0.44, luma));
    float contrast = (luma - 0.49) * 0.04 * smoothstep(0.19, 0.86, luma);
    vec3 color = clamp(srgb + lift + contrast, 0.0, 1.0);
    vec3 low = color / 12.92;
    vec3 high = pow((color + 0.055) / 1.055, vec3(2.4));
    return mix(low, high, step(vec3(0.04045), color)) * 0.78;
  }
`;

const photoFeather = `
  float featherPhoto(vec2 uv) {
    vec2 edges = min(uv, 1.0 - uv);
    float border = smoothstep(0.0, 0.065, min(edges.x, edges.y));
    float corner = 1.0 - smoothstep(1.12, 1.42, length(uv * 2.0 - 1.0));
    return border * corner;
  }
`;

export const mosaicUnderlayVertex = `
  uniform float uMosaicScale, uMosaicCenterY;
  uniform vec2 uPhotoAspect;
  varying vec2 vPhotoUv;

  void main() {
    const float depth = ${PHOTO_DEPTH} + 0.25;
    vec2 viewTarget = position.xy * uPhotoAspect * uMosaicScale + vec2(0.0, uMosaicCenterY);
    gl_Position = projectionMatrix * vec4(viewTarget * depth, -depth, 1.0);
    vPhotoUv = uv;
  }
`;

export const mosaicUnderlayFragment = `
  uniform sampler2D uPhoto;
  uniform float uUnderlayOpacity;
  varying vec2 vPhotoUv;
  ${photoGrade}
  ${photoFeather}

  void main() {
    vec4 photo = texture2D(uPhoto, vPhotoUv);
    float alpha = photo.a * featherPhoto(vPhotoUv) * uUnderlayOpacity;
    if (alpha < 0.002) discard;
    gl_FragColor = vec4(gradePhoto(photo.rgb), alpha);
  }
`;

export const mosaicPosition = `
  uniform float uMosaicBlend, uMosaicGather, uMosaicBurst;
  uniform float uMosaicScale, uMosaicCenterY, uMosaicPointSize;
  uniform vec2 uPhotoAspect, uMosaicStep;
  attribute vec4 aPhotoPosition, aPhotoColor;
  varying vec4 vPhotoColor;
  varying vec2 vPhotoTrail;
  ${photoGrade}
  ${photoFeather}

  void placeMosaic(vec3 source, float seed, float wink) {
    float phase = uTime * (0.8 + seed * 0.45) + seed * 52.0;
    float edge = aPhotoPosition.w;
    vec2 hover = vec2(sin(phase), cos(phase * 1.17)) * uMosaicStep * edge * 0.52;
    vec2 photo = aPhotoPosition.xy + hover;
    float depth = ${PHOTO_DEPTH} - aPhotoPosition.z - 0.024 * sin(phase);
    vec2 viewTarget = photo * uMosaicScale + vec2(0.0, uMosaicCenterY);
    vec3 target = vec3(viewTarget * depth, -depth);

    vec3 view = (modelViewMatrix * vec4(source, 1.0)).xyz;
    vec3 point = mix(view, target, uMosaicBlend);
    float arc = sin(uMosaicBlend * 3.14159265);
    point += arc * vec3(sin(seed * 43.0), cos(seed * 62.0), cos(seed * 37.0)) * 0.32;
    vec2 outward = normalize(aPhotoPosition.xy + vec2(0.0001));
    point += uMosaicBurst * vec3(outward * (0.45 + seed), seed * 1.8 - 0.9);
    float coreDistance = sqrt(fract(seed * 173.31));
    float coreFalloff = exp(-3.8 * coreDistance * coreDistance);
    float radius = mix(0.17, 0.34, step(0.979, seed)) * coreDistance;
    float orbit = seed * 549.0 + uTime * (0.8 + seed);
    vec2 coreXY = vec2(cos(orbit), sin(orbit)) * radius;
    coreXY.y += ${PHOTO_DEPTH} * uMosaicCenterY;
    vec3 core = vec3(coreXY, -${PHOTO_DEPTH} + 0.48 * (fract(seed * 89.41) - 0.5));
    gl_Position = projectionMatrix * vec4(mix(point, core, uMosaicGather), 1.0);

    float photoSize = uMosaicPointSize * (0.98 + seed * 0.04 + wink * 0.016 + edge * 0.18);
    gl_PointSize = mix(gl_PointSize, max(0.85, photoSize * uDpr), uMosaicBlend);
    gl_PointSize = mix(gl_PointSize, (1.15 + seed * 1.7) * uDpr, uMosaicGather);

    vec3 tint = mix(gradePhoto(aPhotoColor.rgb), vec3(0.40, 0.53, 0.75), edge * 0.055);
    vec3 coreTint = mix(uCore, uFirTip, 0.32 + seed * 0.35) * (0.25 + 1.52 * coreFalloff);
    tint = mix(tint, coreTint, uMosaicGather);
    vec2 uv = aPhotoPosition.xy / uPhotoAspect + 0.5;
    float rimSparkle = 0.045 + edge * (0.075 + 0.12 * pow(0.5 + 0.5 * wink, 5.0));
    float opacity = (0.75 + seed * 0.10 + wink * 0.027) * aPhotoColor.a * mix(rimSparkle, 1.0, featherPhoto(uv));
    vPhotoColor = vec4(tint, mix(opacity, 0.16 + 0.62 * coreFalloff, uMosaicGather));
    vPhotoTrail = normalize(vec2(-cos(phase), -sin(phase * 1.17)) + 0.0001)
      * edge * (1.0 - uMosaicGather);
  }
`;
