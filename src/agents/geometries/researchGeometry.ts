import * as THREE from 'three';
import {
  applyGeometryNormalization,
  computeGeometryNormalization,
  sampleFrontSurface,
  type AgentGeometryBundle,
} from '../../geometry/jellyGeometries';

/**
 * Research Agent: Peach translucent gummy magnifying glass with a watertight
 * circular rim, rounded diagonal handle, and a real curved biconvex circular lens.
 */
export function createResearchBundle(): AgentGeometryBundle {
  const outerR = 0.56;
  const innerR = 0.39;
  const handleHalfWidth = 0.128;
  const handleLength = 1.15;
  const handleAngle = -Math.PI * 0.27; // angled down-right
  const dTheta = Math.asin(handleHalfWidth / outerR);

  const dirX = Math.cos(handleAngle);
  const dirY = Math.sin(handleAngle);
  const perpX = -dirY;
  const perpY = dirX;

  const shape = new THREE.Shape();
  const ringArcSegments = 56;
  const startAngle = handleAngle + dTheta;
  const endAngle = handleAngle + Math.PI * 2 - dTheta;

  // Trace circular rim CCW leaving a clean opening for the handle.
  for (let i = 0; i <= ringArcSegments; i += 1) {
    const t = i / ringArcSegments;
    const angle = startAngle + (endAngle - startAngle) * t;
    const px = Math.cos(angle) * outerR;
    const py = Math.sin(angle) * outerR;
    if (i === 0) {
      shape.moveTo(px, py);
    } else {
      shape.lineTo(px, py);
    }
  }

  // Extend handle to rounded semicircular tip.
  const tipCenterX = dirX * handleLength;
  const tipCenterY = dirY * handleLength;
  const tipArcSegments = 16;

  shape.lineTo(tipCenterX - perpX * handleHalfWidth, tipCenterY - perpY * handleHalfWidth);

  for (let i = 1; i <= tipArcSegments; i += 1) {
    const t = i / tipArcSegments;
    const angle = handleAngle - Math.PI / 2 + Math.PI * t;
    shape.lineTo(
      tipCenterX + Math.cos(angle) * handleHalfWidth,
      tipCenterY + Math.sin(angle) * handleHalfWidth
    );
  }

  shape.lineTo(Math.cos(startAngle) * outerR, Math.sin(startAngle) * outerR);
  shape.closePath();

  // Real circular inner hole for the magnifying lens.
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

  const depth = 0.1;
  const ringGeometry = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: 0.1,
    bevelSize: 0.065,
    bevelSegments: 9,
    curveSegments: 32,
  });

  const norm = computeGeometryNormalization(ringGeometry, 1.66);
  applyGeometryNormalization(ringGeometry, norm);

  // Real curved biconvex translucent lens nested cleanly inside the circular rim.
  const lensGeometry = new THREE.SphereGeometry(innerR + 0.032, 48, 32);
  lensGeometry.scale(1, 1, 0.34);
  lensGeometry.translate(0, 0, depth / 2);
  applyGeometryNormalization(lensGeometry, norm);

  const lensBox = lensGeometry.boundingBox ?? new THREE.Box3();
  const lensCenter = new THREE.Vector3();
  lensBox.getCenter(lensCenter);

  const eyeHalfSpacing = 0.145;
  const eyeY = lensCenter.y + 0.015;
  const eyeLeftSurface = sampleFrontSurface(lensGeometry, lensCenter.x - eyeHalfSpacing, eyeY);
  const eyeRightSurface = sampleFrontSurface(lensGeometry, lensCenter.x + eyeHalfSpacing, eyeY);

  const center = new THREE.Vector3();
  const size = new THREE.Vector3();
  (ringGeometry.boundingBox ?? new THREE.Box3()).getCenter(center);
  (ringGeometry.boundingBox ?? new THREE.Box3()).getSize(size);

  return {
    primaryGeometry: ringGeometry,
    secondaryMeshes: [
      {
        id: 'research-lens',
        geometry: lensGeometry,
        materialOverrides: {
          color: '#ffd6be',
          attenuationColor: '#ff8a52',
          attenuationDistance: 1.45,
          transmission: 0.96,
          thickness: 0.85,
          ior: 1.48,
          roughness: 0.02,
          clearcoat: 1.0,
          clearcoatRoughness: 0.015,
        },
      },
    ],
    center,
    size,
    eyeLeftSurface,
    eyeRightSurface,
    eyeScale: [0.066, 0.088, 0.05],
    eyeEmbedDepth: 0.014,
    defaultRotation: [0.04, 0.08, 0],
    dispose: () => {
      ringGeometry.dispose();
      lensGeometry.dispose();
    },
  };
}
