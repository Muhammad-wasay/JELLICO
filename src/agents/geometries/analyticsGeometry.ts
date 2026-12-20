import * as THREE from 'three';
import {
  applyGeometryNormalization,
  computeGeometryNormalization,
  sampleFrontSurface,
  type AgentGeometryBundle,
} from '../../geometry/jellyGeometries';

/**
 * Analytics Agent: Sunny yellow translucent gummy 3-bar chart with ascending
 * rounded bars connected by a continuous sculpted glossy base.
 */
export function createAnalyticsBundle(): AgentGeometryBundle {
  const shape = new THREE.Shape();
  const baseY = 0;
  const valleyY = 0.15;
  const r = 0.065;

  const bars: ReadonlyArray<{ left: number; right: number; top: number }> = [
    { left: -0.68, right: -0.34, top: 0.58 },
    { left: -0.17, right: 0.17, top: 1.06 },
    { left: 0.34, right: 0.68, top: 1.56 },
  ];

  // Bottom-left rounded corner along connected base.
  shape.moveTo(-0.68 + r, baseY);
  shape.lineTo(0.68 - r, baseY);
  shape.quadraticCurveTo(0.68, baseY, 0.68, baseY + r);

  // Ascend right bar -> middle bar -> left bar CCW with rounded tops and valley fillets.
  for (let i = bars.length - 1; i >= 0; i -= 1) {
    const bar = bars[i];
    if (!bar) {
      continue;
    }
    shape.lineTo(bar.right, bar.top - r);
    shape.quadraticCurveTo(bar.right, bar.top, bar.right - r, bar.top);
    shape.lineTo(bar.left + r, bar.top);
    shape.quadraticCurveTo(bar.left, bar.top, bar.left, bar.top - r);

    if (i > 0) {
      const prevBar = bars[i - 1];
      if (prevBar) {
        shape.lineTo(bar.left, valleyY + 0.04);
        shape.quadraticCurveTo(bar.left, valleyY, bar.left - 0.04, valleyY);
        shape.lineTo(prevBar.right + 0.04, valleyY);
        shape.quadraticCurveTo(prevBar.right, valleyY, prevBar.right, valleyY + 0.04);
      }
    }
  }

  shape.lineTo(-0.68, baseY + r);
  shape.quadraticCurveTo(-0.68, baseY, -0.68 + r, baseY);
  shape.closePath();

  const chartGeometry = new THREE.ExtrudeGeometry(shape, {
    depth: 0.16,
    bevelEnabled: true,
    bevelThickness: 0.095,
    bevelSize: 0.052,
    bevelSegments: 8,
    curveSegments: 20,
  });

  const norm = computeGeometryNormalization(chartGeometry, 1.64);
  applyGeometryNormalization(chartGeometry, norm);

  const center = new THREE.Vector3();
  const size = new THREE.Vector3();
  (chartGeometry.boundingBox ?? new THREE.Box3()).getCenter(center);
  (chartGeometry.boundingBox ?? new THREE.Box3()).getSize(size);

  // Cute eyes nestled near the top face of the tallest right bar.
  const rightBarCenterX = 0.51 * norm.scale + norm.shiftX;
  const eyeHalfSpacing = 0.082;
  const eyeY = 1.24 * norm.scale + norm.shiftY;
  const eyeLeftSurface = sampleFrontSurface(chartGeometry, rightBarCenterX - eyeHalfSpacing, eyeY);
  const eyeRightSurface = sampleFrontSurface(chartGeometry, rightBarCenterX + eyeHalfSpacing, eyeY);

  return {
    primaryGeometry: chartGeometry,
    center,
    size,
    eyeLeftSurface,
    eyeRightSurface,
    eyeScale: [0.05, 0.068, 0.04],
    eyeEmbedDepth: 0.012,
    defaultRotation: [0.04, -0.14, 0],
    dispose: () => {
      chartGeometry.dispose();
    },
  };
}
