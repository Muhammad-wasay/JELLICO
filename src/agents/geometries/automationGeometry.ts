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
 * Automation Agent: Mint-teal translucent gummy gear with 8 chunky rounded teeth,
 * a real inner cutout, and a recessed glossy mint center hub carrying the eyes.
 */
export function createAutomationBundle(): AgentGeometryBundle {
  const teeth = 8;
  const rootR = 0.54;
  const outerR = 0.78;
  const innerR = 0.335;
  const samples = 192;

  const shape = new THREE.Shape();
  for (let i = 0; i <= samples; i += 1) {
    const theta = (i / samples) * Math.PI * 2;
    const wave = Math.cos(theta * teeth);
    const tooth = smoothstep(-0.28, 0.34, wave);
    const r = rootR + (outerR - rootR) * tooth;
    const px = Math.cos(theta) * r;
    const py = Math.sin(theta) * r;
    if (i === 0) {
      shape.moveTo(px, py);
    } else {
      shape.lineTo(px, py);
    }
  }
  shape.closePath();

  // Inner gear bore (CW hole).
  const hole = new THREE.Path();
  const holeSegments = 48;
  for (let i = 0; i <= holeSegments; i += 1) {
    const angle = -(i / holeSegments) * Math.PI * 2;
    const hx = Math.cos(angle) * innerR;
    const hy = Math.sin(angle) * innerR;
    if (i === 0) {
      hole.moveTo(hx, hy);
    } else {
      hole.lineTo(hx, hy);
    }
  }
  shape.holes.push(hole);

  const depth = 0.12;
  const gearGeometry = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: 0.095,
    bevelSize: 0.055,
    bevelSegments: 8,
    curveSegments: 24,
  });

  const norm = computeGeometryNormalization(gearGeometry, 1.62);
  applyGeometryNormalization(gearGeometry, norm);

  // Recessed glossy translucent mint hub seated inside the bore.
  const hubGeometry = new THREE.SphereGeometry(innerR + 0.032, 40, 24);
  hubGeometry.scale(1, 1, 0.36);
  hubGeometry.translate(0, 0, depth / 2);
  applyGeometryNormalization(hubGeometry, norm);

  const hubBox = hubGeometry.boundingBox ?? new THREE.Box3();
  const hubCenter = new THREE.Vector3();
  hubBox.getCenter(hubCenter);

  const center = new THREE.Vector3();
  const size = new THREE.Vector3();
  (gearGeometry.boundingBox ?? new THREE.Box3()).getCenter(center);
  (gearGeometry.boundingBox ?? new THREE.Box3()).getSize(size);

  const eyeHalfSpacing = 0.125;
  const eyeY = hubCenter.y + 0.015;
  const eyeLeftSurface = sampleFrontSurface(hubGeometry, hubCenter.x - eyeHalfSpacing, eyeY);
  const eyeRightSurface = sampleFrontSurface(hubGeometry, hubCenter.x + eyeHalfSpacing, eyeY);

  return {
    primaryGeometry: gearGeometry,
    secondaryMeshes: [
      {
        id: 'automation-hub',
        geometry: hubGeometry,
        materialOverrides: {
          color: '#a3ffea',
          attenuationColor: '#00c492',
          attenuationDistance: 1.35,
          transmission: 0.95,
          thickness: 0.9,
          roughness: 0.025,
        },
      },
    ],
    center,
    size,
    eyeLeftSurface,
    eyeRightSurface,
    eyeScale: [0.064, 0.084, 0.048],
    eyeEmbedDepth: 0.014,
    defaultRotation: [0.04, -0.08, 0.08],
    dispose: () => {
      gearGeometry.dispose();
      hubGeometry.dispose();
    },
  };
}
