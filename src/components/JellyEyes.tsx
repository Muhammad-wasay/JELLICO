import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { startEyeBlinkLoop, type EyeBlinkState } from '../animations/jellyMotion';
import type { SurfaceSample } from '../geometry/jellyGeometries';

export interface JellyEyesProps {
  readonly leftSurface: SurfaceSample;
  readonly rightSurface: SurfaceSample;
  readonly eyeScale?: readonly [number, number, number];
  readonly embedDepth?: number;
  readonly enableTracking?: boolean;
}

interface EyePlacement {
  readonly position: [number, number, number];
  readonly quaternion: THREE.Quaternion;
}

function computeEyePlacement(surface: SurfaceSample, embedDepth: number): EyePlacement {
  const forward = new THREE.Vector3(0, 0, 1);
  // Gently blend surface normal toward world forward so eyes stay crisp and expressive.
  const facing = surface.normal.clone().lerp(forward, 0.45).normalize();
  const pos = surface.position.clone().addScaledVector(surface.normal, -embedDepth);
  const quaternion = new THREE.Quaternion().setFromUnitVectors(forward, facing);
  return {
    position: [pos.x, pos.y, pos.z],
    quaternion,
  };
}

export function JellyEyes({
  leftSurface,
  rightSurface,
  eyeScale = [0.092, 0.122, 0.072],
  embedDepth = 0.018,
  enableTracking = true,
}: JellyEyesProps) {
  const leftBlinkRef = useRef<THREE.Group>(null);
  const rightBlinkRef = useRef<THREE.Group>(null);
  const leftLookRef = useRef<THREE.Group>(null);
  const rightLookRef = useRef<THREE.Group>(null);
  const blinkStateRef = useRef<EyeBlinkState>({ scaleY: 1 });
  const currentLookRef = useRef<THREE.Vector2>(new THREE.Vector2(0, 0));

  const leftPlacement = useMemo(
    () => computeEyePlacement(leftSurface, embedDepth),
    [leftSurface, embedDepth]
  );
  const rightPlacement = useMemo(
    () => computeEyePlacement(rightSurface, embedDepth),
    [rightSurface, embedDepth]
  );

  const eyeGeometry = useMemo(() => new THREE.SphereGeometry(1, 24, 20), []);
  const mainCatchlightGeometry = useMemo(() => new THREE.SphereGeometry(0.024, 14, 14), []);
  const subCatchlightGeometry = useMemo(() => new THREE.SphereGeometry(0.011, 12, 12), []);

  useEffect(() => {
    const stopBlink = startEyeBlinkLoop(blinkStateRef.current);
    return () => {
      stopBlink();
      eyeGeometry.dispose();
      mainCatchlightGeometry.dispose();
      subCatchlightGeometry.dispose();
    };
  }, [eyeGeometry, mainCatchlightGeometry, subCatchlightGeometry]);

  useFrame((state, delta) => {
    const blinkY = blinkStateRef.current.scaleY;
    if (leftBlinkRef.current) {
      leftBlinkRef.current.scale.y = blinkY;
    }
    if (rightBlinkRef.current) {
      rightBlinkRef.current.scale.y = blinkY;
    }

    if (!enableTracking) {
      return;
    }

    const damping = 1 - Math.exp(-5.5 * Math.min(delta, 0.05));
    const targetX = THREE.MathUtils.clamp(state.pointer.x * 0.028, -0.03, 0.03);
    const targetY = THREE.MathUtils.clamp(state.pointer.y * 0.022, -0.024, 0.024);

    currentLookRef.current.x = THREE.MathUtils.lerp(currentLookRef.current.x, targetX, damping);
    currentLookRef.current.y = THREE.MathUtils.lerp(currentLookRef.current.y, targetY, damping);

    if (leftLookRef.current) {
      leftLookRef.current.position.x = currentLookRef.current.x;
      leftLookRef.current.position.y = currentLookRef.current.y;
    }
    if (rightLookRef.current) {
      rightLookRef.current.position.x = currentLookRef.current.x;
      rightLookRef.current.position.y = currentLookRef.current.y;
    }
  });

  const mainCatchlightPos: readonly [number, number, number] = [
    -eyeScale[0] * 0.28,
    eyeScale[1] * 0.3,
    eyeScale[2] * 0.9,
  ];
  const subCatchlightPos: readonly [number, number, number] = [
    eyeScale[0] * 0.26,
    -eyeScale[1] * 0.22,
    eyeScale[2] * 0.88,
  ];

  const renderEye = (
    name: string,
    placement: EyePlacement,
    blinkRef: React.RefObject<THREE.Group | null>,
    lookRef: React.RefObject<THREE.Group | null>
  ) => (
    <group name={name} position={placement.position} quaternion={placement.quaternion}>
      <group ref={lookRef}>
        <group ref={blinkRef}>
          {/* transparent=true excludes eyes from Three.js transmissionSamplerMap, preventing refracted dark patches */}
          <mesh
            geometry={eyeGeometry}
            scale={[eyeScale[0], eyeScale[1], eyeScale[2]]}
            renderOrder={1}
          >
            <meshPhysicalMaterial
              color="#190810"
              roughness={0.05}
              metalness={0}
              clearcoat={1.0}
              clearcoatRoughness={0.03}
              envMapIntensity={0.4}
              transparent
              opacity={1}
              depthWrite
            />
          </mesh>
          <mesh
            geometry={mainCatchlightGeometry}
            position={[mainCatchlightPos[0], mainCatchlightPos[1], mainCatchlightPos[2]]}
            renderOrder={2}
          >
            <meshBasicMaterial
              color="#ffffff"
              toneMapped={false}
              transparent
              opacity={0.98}
              depthWrite={false}
            />
          </mesh>
          <mesh
            geometry={subCatchlightGeometry}
            position={[subCatchlightPos[0], subCatchlightPos[1], subCatchlightPos[2]]}
            renderOrder={2}
          >
            <meshBasicMaterial
              color="#ffffff"
              toneMapped={false}
              transparent
              opacity={0.92}
              depthWrite={false}
            />
          </mesh>
        </group>
      </group>
    </group>
  );

  return (
    <group name="jelly-eyes">
      {renderEye('jelly-eye-left', leftPlacement, leftBlinkRef, leftLookRef)}
      {renderEye('jelly-eye-right', rightPlacement, rightBlinkRef, rightLookRef)}
    </group>
  );
}
