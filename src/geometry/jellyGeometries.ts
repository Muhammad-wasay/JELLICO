import * as THREE from 'three';

export interface JellyMaterialPreset {
  readonly id: string;
  readonly color: string;
  readonly attenuationColor: string;
  readonly attenuationDistance: number;
  readonly transmission: number;
  readonly thickness: number;
  readonly ior: number;
  readonly roughness: number;
  readonly clearcoat: number;
  readonly clearcoatRoughness: number;
  readonly sheenColor: string;
  readonly sheen: number;
  readonly sheenRoughness: number;
  readonly specularColor: string;
  readonly specularIntensity: number;
  readonly envMapIntensity: number;
  readonly coreDeepColor: string;
  readonly coreMidColor: string;
  readonly coreBacklitColor: string;
  readonly coreRimBlendColor: string;
  readonly shadowColor: string;
  readonly shadowOpacity: number;
  readonly contactColor: string;
  readonly causticColor: string;
}

export interface MainAssistantGeometryOptions {
  readonly radius?: number;
  readonly widthSegments?: number;
  readonly heightSegments?: number;
}

export interface SculptedJellyAsset {
  readonly geometry: THREE.BufferGeometry;
  readonly center: THREE.Vector3;
  readonly size: THREE.Vector3;
  readonly baseRadius: number;
}

export interface SurfaceSample {
  readonly position: THREE.Vector3;
  readonly normal: THREE.Vector3;
}

export interface SecondaryMeshSpec {
  readonly id: string;
  readonly geometry: THREE.BufferGeometry;
  readonly position?: readonly [number, number, number];
  readonly rotation?: readonly [number, number, number];
  readonly materialOverrides?: Partial<JellyMaterialPreset>;
}

export interface AccentMeshSpec {
  readonly id: string;
  readonly geometry: THREE.BufferGeometry;
  readonly position: readonly [number, number, number];
  readonly rotation?: readonly [number, number, number];
  readonly color: string;
  readonly opacity?: number;
  readonly roughness?: number;
  readonly clearcoat?: number;
}

export interface AgentGeometryBundle {
  readonly primaryGeometry: THREE.BufferGeometry;
  readonly secondaryMeshes?: ReadonlyArray<SecondaryMeshSpec>;
  readonly accentMeshes?: ReadonlyArray<AccentMeshSpec>;
  readonly center: THREE.Vector3;
  readonly size: THREE.Vector3;
  readonly eyeLeftSurface: SurfaceSample;
  readonly eyeRightSurface: SurfaceSample;
  readonly eyeScale: readonly [number, number, number];
  readonly eyeEmbedDepth: number;
  readonly defaultRotation?: readonly [number, number, number];
  readonly dispose: () => void;
}

export interface GeometryNormalization {
  readonly scale: number;
  readonly shiftX: number;
  readonly shiftY: number;
  readonly shiftZ: number;
}

/**
 * Computes a uniform scale + shift transform that centers X/Z on 0,
 * rests the exact lowest vertex on y = 0, and optionally matches targetHeight.
 */
export function computeGeometryNormalization(
  geometry: THREE.BufferGeometry,
  targetHeight?: number
): GeometryNormalization {
  geometry.computeBoundingBox();
  const box = geometry.boundingBox ?? new THREE.Box3();
  const rawSize = new THREE.Vector3();
  const rawCenter = new THREE.Vector3();
  box.getSize(rawSize);
  box.getCenter(rawCenter);

  const scale = targetHeight && rawSize.y > 0 ? targetHeight / rawSize.y : 1;
  return {
    scale,
    shiftX: -rawCenter.x * scale,
    shiftY: -box.min.y * scale,
    shiftZ: -rawCenter.z * scale,
  };
}

export function applyGeometryNormalization(
  geometry: THREE.BufferGeometry,
  norm: GeometryNormalization
): THREE.BufferGeometry {
  if (norm.scale !== 1) {
    geometry.scale(norm.scale, norm.scale, norm.scale);
  }
  geometry.translate(norm.shiftX, norm.shiftY, norm.shiftZ);
  geometry.computeVertexNormals();
  geometry.computeBoundingBox();
  return geometry;
}

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value));
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

/**
 * Sculpts a continuous, plump, glossy Jellico jelly ball once at mount.
 * Lowest vertex is translated to y = 0 so floor-pivoted squash-and-stretch never clips.
 */
export function createMainAssistantGeometry(
  options: MainAssistantGeometryOptions = {}
): SculptedJellyAsset {
  const radius = options.radius ?? 0.94;
  const widthSegments = options.widthSegments ?? 72;
  const heightSegments = options.heightSegments ?? 56;

  const geometry = new THREE.SphereGeometry(radius, widthSegments, heightSegments);
  const position = geometry.getAttribute('position') as THREE.BufferAttribute;

  let minY = Number.POSITIVE_INFINITY;

  for (let i = 0; i < position.count; i += 1) {
    let x = position.getX(i);
    let y = position.getY(i);
    let z = position.getZ(i);

    const nx = x / radius;
    const ny = y / radius;
    const nz = z / radius;

    // Subtle organic smoothness preserving a plump, nearly spherical Jellico jelly ball.
    const organicWave =
      0.005 * Math.sin(nx * 2.0 + 0.4) * Math.cos(ny * 2.0 - 0.2) +
      0.004 * Math.sin(nz * 2.1 - 0.5) * Math.cos(nx * 1.7 + 0.25);

    const gravityBelly = 1 + 0.014 * Math.exp(-Math.pow((ny + 0.22) / 0.68, 2));
    const scaleXZ = gravityBelly * (1 + organicWave);

    x *= 1.018 * scaleXZ;
    z *= 1.01 * scaleXZ;
    y *= 0.982 * (1 + organicWave);

    // Very soft underside roundness so the glossy ball stays plump above its pink shadow.
    const bottomT = smoothstep(-0.62 * radius, -0.96 * radius, y);
    const restingY = -0.91 * radius;
    y = THREE.MathUtils.lerp(y, restingY, bottomT * 0.24);

    if (y < minY) {
      minY = y;
    }

    position.setXYZ(i, x, y, z);
  }

  for (let i = 0; i < position.count; i += 1) {
    position.setY(i, position.getY(i) - minY);
  }

  position.needsUpdate = true;
  geometry.computeVertexNormals();
  geometry.computeBoundingBox();

  const boundingBox = geometry.boundingBox ?? new THREE.Box3();
  const center = new THREE.Vector3();
  const size = new THREE.Vector3();
  boundingBox.getCenter(center);
  boundingBox.getSize(size);

  return {
    geometry,
    center,
    size,
    baseRadius: radius,
  };
}

/**
 * Samples the exact front-facing surface point (+Z side) at (targetX, targetY)
 * using Raycaster so eyes sit accurately on BOTH flat extruded faces (where vertices
 * only exist at the perimeter) and curved spheres/lathes.
 */
export function sampleFrontSurface(
  geometry: THREE.BufferGeometry,
  targetX: number,
  targetY: number
): SurfaceSample {
  geometry.computeBoundingBox();
  const box = geometry.boundingBox ?? new THREE.Box3();
  const rayStartZ = box.max.z + 2;

  const tempMesh = new THREE.Mesh(
    geometry,
    new THREE.MeshBasicMaterial({ side: THREE.FrontSide })
  );
  tempMesh.updateMatrixWorld();

  const raycaster = new THREE.Raycaster(
    new THREE.Vector3(targetX, targetY, rayStartZ),
    new THREE.Vector3(0, 0, -1)
  );
  const hits = raycaster.intersectObject(tempMesh, false);
  (tempMesh.material as THREE.Material).dispose();

  const firstHit = hits[0];
  if (firstHit) {
    const normal = firstHit.face
      ? firstHit.face.normal.clone().normalize()
      : new THREE.Vector3(0, 0, 1);
    return { position: firstHit.point.clone(), normal };
  }

  // Fallback for edge cases where a ray barely misses a hole boundary.
  const position = geometry.getAttribute('position') as THREE.BufferAttribute;
  const normalAttr = geometry.getAttribute('normal') as THREE.BufferAttribute;
  let bestDistanceSq = Number.POSITIVE_INFINITY;
  const outPos = new THREE.Vector3(targetX, targetY, box.max.z);
  const outNormal = new THREE.Vector3(0, 0, 1);

  for (let i = 0; i < position.count; i += 1) {
    const z = position.getZ(i);
    if (z <= 0) {
      continue;
    }
    const dx = position.getX(i) - targetX;
    const dy = position.getY(i) - targetY;
    const distSq = dx * dx + dy * dy;
    if (distSq < bestDistanceSq) {
      bestDistanceSq = distSq;
      outPos.set(position.getX(i), position.getY(i), z);
      outNormal.set(normalAttr.getX(i), normalAttr.getY(i), normalAttr.getZ(i)).normalize();
    }
  }

  return { position: outPos, normal: outNormal };
}

/**
 * Shared high-gloss crystal jelly preset factory preserving Phase 1 optical quality
 * across all Jellico agent characters.
 */
export function createGummyPreset(
  overrides: Partial<JellyMaterialPreset> & Pick<JellyMaterialPreset, 'id' | 'color' | 'attenuationColor'>
): JellyMaterialPreset {
  return {
    attenuationDistance: 1.45,
    transmission: 0.96,
    thickness: 1.25,
    ior: 1.48,
    roughness: 0.015,
    clearcoat: 1.0,
    clearcoatRoughness: 0.01,
    sheenColor: '#ffffff',
    sheen: 0.0,
    sheenRoughness: 0.5,
    specularColor: '#ffffff',
    specularIntensity: 1.0,
    envMapIntensity: 1.65,
    coreDeepColor: overrides.attenuationColor,
    coreMidColor: overrides.color,
    coreBacklitColor: overrides.color,
    coreRimBlendColor: overrides.color,
    shadowColor: overrides.attenuationColor,
    shadowOpacity: 0.3,
    contactColor: overrides.attenuationColor,
    causticColor: overrides.color,
    ...overrides,
  };
}

export const STRAWBERRY_JELLY_PRESET: JellyMaterialPreset = createGummyPreset({
  id: 'main-assistant-strawberry',
  color: '#ff4f7a',
  attenuationColor: '#f0083e',
  attenuationDistance: 0.78,
  transmission: 0.94,
  thickness: 1.85,
  coreDeepColor: '#c4002f',
  coreMidColor: '#ff1e56',
  coreBacklitColor: '#ff6f96',
  coreRimBlendColor: '#ff9ab5',
  shadowColor: '#e64278',
  shadowOpacity: 0.34,
  contactColor: '#e64278',
  causticColor: '#ff80aa',
});
