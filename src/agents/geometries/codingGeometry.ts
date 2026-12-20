import * as THREE from 'three';
import {
  applyGeometryNormalization,
  computeGeometryNormalization,
  sampleFrontSurface,
  type AgentGeometryBundle,
} from '../../geometry/jellyGeometries';

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * Coding Agent: Orange translucent gummy pencil with a single continuous
 * sculpted tip, subtle hex-fluted barrel, ferrule grooves, and plump eraser cap.
 */
export function createCodingBundle(): AgentGeometryBundle {
  const profile: Array<THREE.Vector2> = [
    new THREE.Vector2(0.012, 0.008),
    new THREE.Vector2(0.042, 0.032),
    new THREE.Vector2(0.095, 0.11),
    new THREE.Vector2(0.17, 0.25),
    new THREE.Vector2(0.242, 0.4),
    new THREE.Vector2(0.272, 0.47),
    new THREE.Vector2(0.282, 0.54),
    new THREE.Vector2(0.286, 0.72),
    new THREE.Vector2(0.286, 1.0),
    new THREE.Vector2(0.284, 1.24),
    new THREE.Vector2(0.272, 1.28), // gentle ferrule groove lower
    new THREE.Vector2(0.296, 1.32),
    new THREE.Vector2(0.296, 1.39),
    new THREE.Vector2(0.274, 1.43), // gentle ferrule groove upper
    new THREE.Vector2(0.286, 1.475),
    new THREE.Vector2(0.284, 1.54),
    new THREE.Vector2(0.272, 1.6),
    new THREE.Vector2(0.245, 1.652),
    new THREE.Vector2(0.195, 1.694),
    new THREE.Vector2(0.115, 1.718),
    new THREE.Vector2(0.01, 1.725),
  ];

  const pencilGeometry = new THREE.LatheGeometry(profile, 48);
  // Subtle rounded hexagonal fluting strictly along the barrel zone.
  const pos = pencilGeometry.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i += 1) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const r = Math.hypot(x, z);
    if (r < 0.01) {
      continue;
    }
    const barrelMask = smoothstep(0.49, 0.57, y) * (1 - smoothstep(1.2, 1.26, y));
    if (barrelMask > 0) {
      const theta = Math.atan2(z, x);
      const hexFactor = 1 + 0.036 * Math.cos(theta * 6) * barrelMask;
      pos.setXYZ(i, x * hexFactor, y, z * hexFactor);
    }
  }
  pos.needsUpdate = true;

  const norm = computeGeometryNormalization(pencilGeometry, 1.76);
  applyGeometryNormalization(pencilGeometry, norm);

  const center = new THREE.Vector3();
  const size = new THREE.Vector3();
  (pencilGeometry.boundingBox ?? new THREE.Box3()).getCenter(center);
  (pencilGeometry.boundingBox ?? new THREE.Box3()).getSize(size);

  // Subtle translucent golden-peach ferrule band wrapping the collar groove.
  const ferruleProfile = [
    new THREE.Vector2(0.275, 1.275),
    new THREE.Vector2(0.304, 1.305),
    new THREE.Vector2(0.304, 1.405),
    new THREE.Vector2(0.275, 1.432),
  ];
  const ferruleGeometry = new THREE.LatheGeometry(ferruleProfile, 40);
  applyGeometryNormalization(ferruleGeometry, norm);

  // Glossy dark-amber pencil lead tip accent (excluded from transmissionSamplerMap).
  const leadProfile = [
    new THREE.Vector2(0.008, 0.0),
    new THREE.Vector2(0.04, 0.025),
    new THREE.Vector2(0.072, 0.092),
    new THREE.Vector2(0.008, 0.11),
  ];
  const leadGeometry = new THREE.LatheGeometry(leadProfile, 24);
  applyGeometryNormalization(leadGeometry, norm);

  const eyeHalfSpacing = 0.098;
  const eyeY = 0.99 * norm.scale + norm.shiftY;
  const eyeLeftSurface = sampleFrontSurface(pencilGeometry, norm.shiftX - eyeHalfSpacing, eyeY);
  const eyeRightSurface = sampleFrontSurface(pencilGeometry, norm.shiftX + eyeHalfSpacing, eyeY);

  return {
    primaryGeometry: pencilGeometry,
    secondaryMeshes: [
      {
        id: 'coding-ferrule',
        geometry: ferruleGeometry,
        materialOverrides: {
          color: '#ffd0a6',
          attenuationColor: '#ff7a29',
          attenuationDistance: 1.25,
          transmission: 0.9,
          thickness: 0.7,
        },
      },
    ],
    accentMeshes: [
      {
        id: 'coding-lead-tip',
        geometry: leadGeometry,
        position: [0, 0, 0],
        color: '#6b2c14',
        opacity: 0.92,
        roughness: 0.08,
        clearcoat: 0.9,
      },
    ],
    center,
    size,
    eyeLeftSurface,
    eyeRightSurface,
    eyeScale: [0.052, 0.07, 0.042],
    eyeEmbedDepth: 0.012,
    defaultRotation: [0.05, 0.12, -0.32],
    dispose: () => {
      pencilGeometry.dispose();
      ferruleGeometry.dispose();
      leadGeometry.dispose();
    },
  };
}
