import * as THREE from 'three';
import {
  applyGeometryNormalization,
  computeGeometryNormalization,
  sampleFrontSurface,
  type AccentMeshSpec,
  type AgentGeometryBundle,
} from '../../geometry/jellyGeometries';

/**
 * Writing Agent: Crystal-pink 3D curved Open Book with arched gull-wing pages,
 * a soft recessed center spine crease, and delicate horizontal glossy page lines.
 */
export function createWritingBundle(): AgentGeometryBundle {
  const shape = new THREE.Shape();

  // Trace cross-section CCW: top open arched pages facing +Y (rotated to +Z facing camera).
  shape.moveTo(-0.72, 0.01);
  // Left arched page up to center spine crease
  shape.bezierCurveTo(-0.52, 0.16, -0.22, 0.16, -0.025, 0.025);
  shape.quadraticCurveTo(0, 0.005, 0.025, 0.025);
  // Right arched page down to outer edge
  shape.bezierCurveTo(0.22, 0.16, 0.52, 0.16, 0.72, 0.01);
  // Rounded right outer edge
  shape.quadraticCurveTo(0.77, -0.03, 0.73, -0.1);
  // Bottom cover curving smoothly back to left edge
  shape.bezierCurveTo(0.5, -0.01, 0.22, -0.02, 0.03, -0.13);
  shape.quadraticCurveTo(0, -0.155, -0.03, -0.13);
  shape.bezierCurveTo(-0.22, -0.02, -0.5, -0.01, -0.73, -0.1);
  // Rounded left outer edge closing back to start
  shape.quadraticCurveTo(-0.77, -0.03, -0.72, 0.01);
  shape.closePath();

  const bookGeometry = new THREE.ExtrudeGeometry(shape, {
    depth: 1.04,
    bevelEnabled: true,
    bevelThickness: 0.065,
    bevelSize: 0.048,
    bevelSegments: 8,
    curveSegments: 32,
  });

  // rotateX(+PI/2): (x, y, z) -> (x, -z, +y) so arched open pages (+Y) face +Z toward the camera.
  bookGeometry.rotateX(Math.PI / 2);

  const norm = computeGeometryNormalization(bookGeometry, 1.44);
  applyGeometryNormalization(bookGeometry, norm);

  const center = new THREE.Vector3();
  const size = new THREE.Vector3();
  (bookGeometry.boundingBox ?? new THREE.Box3()).getCenter(center);
  (bookGeometry.boundingBox ?? new THREE.Box3()).getSize(size);

  // Subtle glossy horizontal page lines on the lower half of left & right pages.
  const lineGeometries: THREE.BufferGeometry[] = [];
  const accentMeshes: AccentMeshSpec[] = [];
  const pageXs = [-0.36 * norm.scale, 0.36 * norm.scale];
  const lineYs = [center.y - 0.16, center.y - 0.31];

  let idx = 0;
  for (const px of pageXs) {
    for (const py of lineYs) {
      const surface = sampleFrontSurface(bookGeometry, px, py);
      const lineGeo = new THREE.CapsuleGeometry(0.014 * norm.scale, 0.3 * norm.scale, 6, 10);
      lineGeometries.push(lineGeo);
      accentMeshes.push({
        id: `writing-line-${idx}`,
        geometry: lineGeo,
        position: [px, py, surface.position.z - 0.004],
        rotation: [0, 0, Math.PI / 2],
        color: '#ff69b8',
        opacity: 0.72,
        roughness: 0.06,
        clearcoat: 1.0,
      });
      idx += 1;
    }
  }

  // Soft center spine accent crease running gently along the lower middle.
  const spineSurface = sampleFrontSurface(bookGeometry, 0, center.y - 0.08);
  const spineGeo = new THREE.CapsuleGeometry(0.016 * norm.scale, 0.9 * norm.scale, 6, 12);
  lineGeometries.push(spineGeo);
  accentMeshes.push({
    id: 'writing-spine',
    geometry: spineGeo,
    position: [0, center.y - 0.06, spineSurface.position.z - 0.01],
    color: '#ff52ad',
    opacity: 0.45,
    roughness: 0.08,
    clearcoat: 0.9,
  });

  // Cute expressive eyes nestled cleanly on the upper left & right arched pages.
  const eyeHalfSpacing = 0.25;
  const eyeY = center.y + 0.14;
  const eyeLeftSurface = sampleFrontSurface(bookGeometry, -eyeHalfSpacing, eyeY);
  const eyeRightSurface = sampleFrontSurface(bookGeometry, eyeHalfSpacing, eyeY);

  return {
    primaryGeometry: bookGeometry,
    accentMeshes,
    center,
    size,
    eyeLeftSurface,
    eyeRightSurface,
    eyeScale: [0.066, 0.088, 0.05],
    eyeEmbedDepth: 0.014,
    defaultRotation: [0.16, 0, 0],
    dispose: () => {
      bookGeometry.dispose();
      for (const geo of lineGeometries) {
        geo.dispose();
      }
    },
  };
}
