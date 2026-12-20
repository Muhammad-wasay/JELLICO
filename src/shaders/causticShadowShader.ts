import * as THREE from 'three';

const VERTEX_SHADER = /* glsl */ `
  varying vec2 vUv;

  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const FRAGMENT_SHADER = /* glsl */ `
  uniform vec3 uContactColor;
  uniform vec3 uCausticColor;
  uniform float uLift;
  uniform float uSquash;

  varying vec2 vUv;

  void main() {
    vec2 p = (vUv - 0.5) * 2.0;

    float liftFactor = clamp(uLift / 0.08, 0.0, 1.0);
    float spread = max(0.88, uSquash) + liftFactor * 0.25;

    // Soft Gaussian rosy-pink shadow pool drifting cleanly right (zero hard disc cutout).
    vec2 ambientUv = (p - vec2(0.14, -0.02)) / vec2(0.46 * spread, 0.34 * spread);
    float ambient = exp(-dot(ambientUv, ambientUv) * 3.0) * mix(0.38, 0.24, liftFactor);

    vec2 driftUv = (p - vec2(0.22, -0.03)) / vec2(0.48 * spread, 0.35 * spread);
    float warmDrift = exp(-dot(driftUv, driftUv) * 2.7) * mix(0.18, 0.11, liftFactor);

    // Smooth boundary fade ensures zero visible plane border.
    float boundsFade = 1.0 - smoothstep(0.75, 1.0, length(p));
    float totalAlpha = min(ambient + warmDrift, 0.42) * boundsFade;

    float glowMix = clamp(warmDrift / max(ambient + warmDrift, 0.0001), 0.0, 1.0);
    vec3 color = mix(uContactColor, uCausticColor, glowMix * 0.65);

    gl_FragColor = vec4(color, totalAlpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export function createCausticShadowMaterial(
  contactColor: string,
  causticColor: string
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: VERTEX_SHADER,
    fragmentShader: FRAGMENT_SHADER,
    uniforms: {
      uContactColor: { value: new THREE.Color(contactColor) },
      uCausticColor: { value: new THREE.Color(causticColor) },
      uLift: { value: 0 },
      uSquash: { value: 1 },
    },
    transparent: true,
    depthWrite: false,
    toneMapped: true,
  });
}
