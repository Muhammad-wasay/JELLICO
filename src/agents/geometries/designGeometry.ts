import * as THREE from 'three';
import {
  applyGeometryNormalization,
  computeGeometryNormalization,
  sampleFrontSurface,
  type AccentMeshSpec,
  type AgentGeometryBundle,
} from '../../geometry/jellyGeometries';

function wrapAngle(angle: number): number {
  let a = angle;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

/**
 * Design Agent: Lavender-berry translucent gummy paint palette with a real
 * thumbhole cutout, organic kidney contour, and 5 glossy colorful gummy paint drops.
 */
export function createDesignBundle(): AgentGeometryBundle {
  const shape = new THREE.Shape();
  const segments = 88;

  for (let i = 0; i <= segments; i += 1) {
    const theta = (i / segments) * Math.PI * 2;
    const notchDiff = wrapAngle(theta + 0.62);
    const r =
      0.72 +
      0.08 * Math.cos(theta - 0.5) -
      0.16 * Math.exp(-Math.pow(notchDiff / 0.44, 2));
    const x = Math.cos(theta) * r * 1.12;
    const y = Math.sin(theta) * r * 0.94;
    if (i === 0) {
      shape.moveTo(x, y);
    } else {
      shape.lineTo(x, y);
    }
  }
  shape.closePath();

  // Real oval thumbhole cutout on the lower-right lobe (CW winding for hole).
  const hole = new THREE.Path();
  const holeCx = 0.41;
  const holeCy = -0.14;
  const holeRx = 0.125;
  const holeRy = 0.155;
  const holeTilt = -0.22;
  const holeSegments = 36;
  for (let i = 0; i <= holeSegments; i += 1) {
    const angle = -(i / holeSegments) * Math.PI * 2;
    const lx = Math.cos(angle) * holeRx;
    const ly = Math.sin(angle) * holeRy;
    const hx = holeCx + lx * Math.cos(holeTilt) - ly * Math.sin(holeTilt);
    const hy = holeCy + lx * Math.sin(holeTilt) + ly * Math.cos(holeTilt);
    if (i === 0) {
      hole.moveTo(hx, hy);
    } else {
      hole.lineTo(hx, hy);
    }
  }
  shape.holes.push(hole);

  const depth = 0.1;
  const paletteGeometry = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: 0.11,
    bevelSize: 0.075,
    bevelSegments: 9,
    curveSegments: 32,
  });

  const norm = computeGeometryNormalization(paletteGeometry, 1.56);
  applyGeometryNormalization(paletteGeometry, norm);

  const center = new THREE.Vector3();
  const size = new THREE.Vector3();
  (paletteGeometry.boundingBox ?? new THREE.Box3()).getCenter(center);
  (paletteGeometry.boundingBox ?? new THREE.Box3()).getSize(size);

  // 5 colorful glossy candy paint drops arranged along the upper arc of the palette.
  const paintSpecs: ReadonlyArray<{ angle: number; color: string }> = [
    { angle: 2.86, color: '#ff2e63' }, // Strawberry
    { angle: 2.34, color: '#ff8c2e' }, // Tangerine
    { angle: 1.78, color: '#ffd833' }, // Lemon
    { angle: 1.22, color: '#2ce09b' }, // Mint
    { angle: 0.68, color: '#3ea8ff' }, // Sky Blue
  ];

  const dropGeometries: THREE.BufferGeometry[] = [];
  const accentMeshes: AccentMeshSpec[] = paintSpecs.map((spec, idx) => {
    const px = Math.cos(spec.angle) * 0.49 * 1.12 * norm.scale;
    const py = center.y + Math.sin(spec.angle) * 0.46 * norm.scale;
    const surface = sampleFrontSurface(paletteGeometry, px, py);

    const dropGeo = new THREE.SphereGeometry(0.115 * norm.scale, 20, 16);
    dropGeo.scale(1, 1, 0.44);
    dropGeometries.push(dropGeo);

    return {
      id: `design-paint-${idx}`,
      geometry: dropGeo,
      position: [surface.position.x, surface.position.y, surface.position.z - 0.015],
      color: spec.color,
      opacity: 0.94,
      roughness: 0.06,
      clearcoat: 1.0,
    };
  });

  // Expressive eyes nestled cleanly in the open lower-center-left palm.
  const eyeCenterX = -0.14;
  const eyeHalfSpacing = 0.145;
  const eyeY = center.y - 0.16;
  const eyeLeftSurface = sampleFrontSurface(paletteGeometry, eyeCenterX - eyeHalfSpacing, eyeY);
  const eyeRightSurface = sampleFrontSurface(paletteGeometry, eyeCenterX + eyeHalfSpacing, eyeY);

  return {
    primaryGeometry: paletteGeometry,
    accentMeshes,
    center,
    size,
    eyeLeftSurface,
    eyeRightSurface,
    eyeScale: [0.062, 0.084, 0.048],
    eyeEmbedDepth: 0.014,
    defaultRotation: [0.04, 0.1, -0.06],
    dispose: () => {
      paletteGeometry.dispose();
      for (const geo of dropGeometries) {
        geo.dispose();
      }
    },
  };
}
