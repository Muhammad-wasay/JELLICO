import * as THREE from 'three';
import type { JellyMaterialPreset } from '../geometry/jellyGeometries';

const VERTEX_SHADER = /* glsl */ `
  varying vec3 vNormalView;
  varying vec3 vViewPos;
  varying vec3 vLocalPos;

  void main() {
    vLocalPos = position;
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    vViewPos = -mvPosition.xyz;
    // normalMatrix preserves perpendicular normals even under non-uniform squash-and-stretch.
    vNormalView = normalize(normalMatrix * normal);
    gl_Position = projectionMatrix * mvPosition;
  }
`;

const FRAGMENT_SHADER = /* glsl */ `
  uniform vec3 uCoreColor;
  uniform vec3 uMidColor;
  uniform vec3 uBacklitColor;
  uniform vec3 uRimBlendColor;
  uniform vec3 uLightDirWorld;

  varying vec3 vNormalView;
  varying vec3 vViewPos;
  varying vec3 vLocalPos;

  void main() {
    vec3 N = normalize(vNormalView);
    vec3 V = normalize(vViewPos);
    // Transform world key light into view space so shading stays stable while orbiting or animating.
    vec3 L = normalize((viewMatrix * vec4(uLightDirWorld, 0.0)).xyz);

    float ndotv = clamp(dot(N, V), 0.0, 1.0);
    float wrap = clamp((dot(N, L) + 0.62) / 1.62, 0.0, 1.0);

    // Subtle strawberry subsurface scatter on the lower belly and away from the key light.
    float backScatter = pow(clamp(dot(V, -L) * 0.5 + 0.5, 0.0, 1.0), 1.65) * (1.0 - ndotv * 0.4);
    float lowerGlow = smoothstep(1.05, 0.06, vLocalPos.y) * 0.28;

    // Deeper ruby-strawberry internal core creating rich 3D gummy volume without bruising.
    float centerDepth = pow(ndotv, 0.78);
    float shadeWeight = centerDepth * (0.48 + 0.42 * (1.0 - wrap));
    vec3 innerColor = mix(uMidColor, uCoreColor, clamp(shadeWeight, 0.0, 0.85));
    innerColor = mix(innerColor, uBacklitColor, clamp(backScatter * 0.46 + lowerGlow, 0.0, 0.58));

    float edgeFade = smoothstep(0.08, 0.78, ndotv);
    vec3 finalColor = mix(uRimBlendColor, innerColor, edgeFade);

    gl_FragColor = vec4(finalColor, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export function createJellyCoreMaterial(
  preset: JellyMaterialPreset,
  keyLightWorldPos: readonly [number, number, number] = [-4.4, 4.6, 1.4]
): THREE.ShaderMaterial {
  const lightDir = new THREE.Vector3(
    keyLightWorldPos[0],
    keyLightWorldPos[1],
    keyLightWorldPos[2]
  ).normalize();

  return new THREE.ShaderMaterial({
    vertexShader: VERTEX_SHADER,
    fragmentShader: FRAGMENT_SHADER,
    uniforms: {
      uCoreColor: { value: new THREE.Color(preset.coreDeepColor) },
      uMidColor: { value: new THREE.Color(preset.coreMidColor) },
      uBacklitColor: { value: new THREE.Color(preset.coreBacklitColor) },
      uRimBlendColor: { value: new THREE.Color(preset.coreRimBlendColor) },
      uLightDirWorld: { value: lightDir },
    },
    transparent: false,
    depthWrite: true,
    toneMapped: true,
  });
}
