import {
  BufferAttribute, BufferGeometry, Color, CylinderGeometry, DynamicDrawUsage, Group, IcosahedronGeometry,
  InstancedMesh, MathUtils, MeshPhysicalMaterial, MeshStandardMaterial, Object3D, OctahedronGeometry,
  SphereGeometry, Vector3,
} from 'three';
import { particlePoints, type ParticleFrame } from './particleMaterial';
import { branchTip, driftBetween, sampleNebula, seeded } from './sceneMath';
import type { Themes } from './themes';

type Ornament = {
  tree: Vector3;
  nebula: Vector3;
  position: Vector3;
  seed: number;
  size: number;
  tone: number;
};

const BAUBLES = 52;
const CRYSTALS = 26;
const DIAMONDS = 22;
export const PHOTO_NODES = 12;
const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));

export function createOrnaments(frame: ParticleFrame, themes: Themes) {
  const group = new Group();
  const palette = themes.colors;
  const random = seeded(720126);
  const color = new Color();
  const transform = new Object3D();

  function place(count: number, min: number, max: number, spread: number, node = false) {
    return Array.from({ length: count }, (_, i): Ornament => {
      const angle = GOLDEN_ANGLE * (i + random() * 0.22) + (node ? 1.45 : spread);
      const tier = node ? (i * 5 + Math.floor(i / 3)) % 8 : Math.floor(Math.pow(random(), 1.53) * 9);
      const reach = node ? 0.79 + random() * 0.19 : 0.74 + random() * 0.30;
      const tree = branchTip(random, tier, angle, reach, new Vector3());
      tree.y -= node ? 0.002 : 0.08;
      const nebula = sampleNebula(random, new Vector3(), node ? 0.74 : spread);
      if (node && i % 3 === 0) nebula.multiply(new Vector3(0.63, 1, 0.76));
      return {
        tree,
        nebula,
        position: tree.clone(),
        seed: random(),
        size: MathUtils.lerp(min, max, Math.pow(random(), 1.2)) * (1 - tier * 0.031),
        tone: random(),
      };
    });
  }

  const baubles = place(BAUBLES, 0.073, 0.187, 0.96);
  const crystals = place(CRYSTALS, 0.092, 0.161, 0.82);
  const diamonds = place(DIAMONDS, 0.064, 0.129, 0.91);
  const nodes = place(PHOTO_NODES, 0.064, 0.101, 0.7, true);

  function instances(geometry: BufferGeometry, material: MeshStandardMaterial, count: number) {
    const mesh = new InstancedMesh(geometry, material, count);
    mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    mesh.frustumCulled = false;
    group.add(mesh);
    return mesh;
  }

  const metal = new MeshStandardMaterial({ metalness: themes.metalness, roughness: themes.roughness });
  const crystal = new MeshPhysicalMaterial({
    metalness: 0.26,
    roughness: 0.23,
    clearcoat: 0.84,
    clearcoatRoughness: 0.15,
    transparent: true,
    opacity: themes.crystalOpacity,
    depthWrite: false,
  });
  const facets = new MeshStandardMaterial({ metalness: 0.52, roughness: 0.26, emissiveIntensity: 0.26 });
  const nodeMaterial = new MeshStandardMaterial({ roughness: 0.21, metalness: 0.24, emissiveIntensity: 0.53 });
  const capMaterial = new MeshStandardMaterial({ metalness: 0.76, roughness: 0.35 });

  const sphere = new SphereGeometry(1, 18, 12);
  const baubleMesh = instances(sphere, metal, BAUBLES);
  const crystalMesh = instances(new IcosahedronGeometry(1, 1), crystal, CRYSTALS);
  const diamondMesh = instances(new OctahedronGeometry(1), facets, DIAMONDS);
  const nodeMesh = instances(sphere, nodeMaterial, PHOTO_NODES);
  const capMesh = instances(new CylinderGeometry(0.31, 0.36, 0.3, 10), capMaterial, BAUBLES + CRYSTALS);

  const emitters = [...nodes, ...diamonds];
  const glowPositions = new BufferAttribute(new Float32Array(emitters.length * 3), 3).setUsage(DynamicDrawUsage);
  const glowParams = new BufferAttribute(new Float32Array(emitters.length * 3), 3).setUsage(DynamicDrawUsage);
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', glowPositions);
  geometry.setAttribute('aGlow', glowParams);
  const glows = particlePoints(geometry, frame, {
    uStar: { value: palette.star },
    uCrystal: { value: palette.crystal },
    uTips: { value: palette.ribbonTip },
  }, `
    uniform vec3 uStar, uCrystal, uTips;
    attribute vec3 aGlow;

    void main() {
      float seed = aGlow.x;
      float node = aGlow.y;
      float beat = 0.5 + 0.5 * sin(uTime * 1.88 + seed * 86.0);
      float spark = pow(beat, 5.0);
      vColor = mix(mix(uStar, uTips, 0.73), mix(uCrystal, uStar, 0.63), node)
        * (1.14 + spark * mix(3.32, 0.45, node));
      vOpacity = aGlow.z * mix(0.21 + 0.43 * spark, 0.38 + 0.23 * beat, node);
      vShape = 1.0 + node;
      placePoint(position, mix(0.30 + beat * 0.11, 0.45 + beat * 0.16, node));
    }
  `, 4);
  glows.material.depthTest = false;
  group.add(glows);

  function updateColors() {
    metal.metalness = themes.metalness;
    metal.roughness = themes.roughness;
    crystal.color.copy(palette.crystal);
    crystal.opacity = themes.crystalOpacity;
    facets.color.copy(palette.accent);
    facets.emissive.copy(palette.star);
    nodeMaterial.color.copy(palette.ribbonTip);
    nodeMaterial.emissive.copy(palette.star);
    capMaterial.color.copy(palette.accent);
    for (let i = 0; i < baubles.length; i++) {
      const tone = baubles[i].tone;
      color.copy(tone < 0.61 ? palette.metal : palette.accent);
      color.multiplyScalar(0.77 + tone * 0.32);
      baubleMesh.setColorAt(i, color);
    }
    if (baubleMesh.instanceColor) baubleMesh.instanceColor.needsUpdate = true;
  }

  function update(time: number, morph: number, activeNode: number, travel: number, visibility: number) {
    group.visible = visibility > 0;
    glows.material.uniforms.uDisplay.value = visibility;
    function compose(ornament: Ornament, stretch: number, squash: number, size: number) {
      const seed = ornament.seed;
      transform.position.copy(ornament.position);
      transform.rotation.set(
        Math.sin(time * 0.44 + seed * 40) * (0.15 + morph * 0.58),
        seed * 17.5 + time * (0.12 + morph * 0.44),
        Math.sin(time * 0.65 + seed * 14) * (0.20 + morph * 0.37),
      );
      transform.scale.set(size * squash, size * stretch, size * squash);
      transform.updateMatrix();
    }

    function updateSet(mesh: InstancedMesh, set: Ornament[], stretch: number, squash: number, capOffset?: number) {
      for (let i = 0; i < set.length; i++) {
        const item = set[i];
        driftBetween(item.position, item.tree, item.nebula, item.seed, time, morph);
        const remnant = mesh === nodeMesh && i === activeNode ? 1 - MathUtils.smoothstep(travel, 0.02, 0.34) : 1;
        const size = item.size * (1 + morph * 0.16) * remnant * visibility;
        compose(item, stretch, squash, size);
        mesh.setMatrixAt(i, transform.matrix);
        if (capOffset !== undefined) {
          transform.position.y += size * 1.01;
          transform.updateMatrix();
          capMesh.setMatrixAt(i + capOffset, transform.matrix);
        }
      }
      mesh.instanceMatrix.needsUpdate = true;
    }

    updateSet(baubleMesh, baubles, 1, 1, 0);
    updateSet(crystalMesh, crystals, 1, 1, BAUBLES);
    updateSet(diamondMesh, diamonds, 1.47, 0.71);
    updateSet(nodeMesh, nodes, 1, 1);
    capMesh.instanceMatrix.needsUpdate = true;

    for (let i = 0; i < emitters.length; i++) {
      const { position, seed } = emitters[i];
      const hide = i === activeNode ? MathUtils.smoothstep(travel, 0.03, 0.36) : 0;
      glowPositions.setXYZ(i, position.x, position.y, position.z);
      glowParams.setXYZ(i, seed, Number(i < PHOTO_NODES), 1 - hide);
    }
    glowPositions.needsUpdate = true;
    glowParams.needsUpdate = true;
  }

  updateColors();
  return { group, nodes, update, updateColors };
}
