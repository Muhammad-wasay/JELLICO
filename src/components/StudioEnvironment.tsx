import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { Environment, Lightformer } from '@react-three/drei';
import * as THREE from 'three';
import type { JellyMotionState } from '../animations/jellyMotion';
import { createCausticShadowMaterial } from '../shaders/causticShadowShader';
import { StudioWordmarkBackdrop } from './StudioWordmarkBackdrop';

export interface StudioEnvironmentProps {
  readonly motionStateRef?: React.RefObject<JellyMotionState>;
  readonly contactColor?: string;
  readonly causticColor?: string;
  readonly showCenterShadow?: boolean;
  readonly showBackdropWordmark?: boolean;
  readonly isPortrait?: boolean;
}

/**
 * Generates a smooth seamless cyclorama ("infinity cove") curving from a flat
 * studio floor into a vertical pastel pink backdrop wall.
 */
function createCycloramaGeometry(): THREE.BufferGeometry {
  const width = 56;
  const floorFrontZ = 16;
  const curveStartZ = -1.9;
  const curveRadius = 2.8;
  const wallTopY = 18;
  const curveSegments = 28;

  const profile: Array<[number, number]> = [
    [0, floorFrontZ],
    [0, curveStartZ + 3.0],
    [0, curveStartZ],
  ];

  for (let i = 1; i <= curveSegments; i += 1) {
    const theta = (i / curveSegments) * (Math.PI / 2);
    const z = curveStartZ - Math.sin(theta) * curveRadius;
    const y = curveRadius * (1 - Math.cos(theta));
    profile.push([y, z]);
  }

  profile.push([curveRadius + 4.0, curveStartZ - curveRadius]);
  profile.push([wallTopY, curveStartZ - curveRadius]);

  const cols = 2;
  const rows = profile.length;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let r = 0; r < rows; r += 1) {
    const point = profile[r];
    if (!point) {
      continue;
    }
    const [y, z] = point;
    const v = r / (rows - 1);

    for (let c = 0; c < cols; c += 1) {
      const x = c === 0 ? -width / 2 : width / 2;
      positions.push(x, y, z);
      uvs.push(c, v);
    }
  }

  for (let r = 0; r < rows - 1; r += 1) {
    const a = r * cols;
    const b = a + 1;
    const c = (r + 1) * cols + 1;
    const d = (r + 1) * cols;
    indices.push(a, b, c);
    indices.push(a, c, d);
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

export function StudioEnvironment({
  motionStateRef,
  contactColor = '#df4d7a',
  causticColor = '#ff7ca4',
  showCenterShadow = false,
  showBackdropWordmark = false,
  isPortrait = false,
}: StudioEnvironmentProps) {
  const cycloramaGeometry = useMemo(() => createCycloramaGeometry(), []);
  const causticMaterial = useMemo(
    () => createCausticShadowMaterial(contactColor, causticColor),
    [contactColor, causticColor]
  );

  const causticRef = useRef<THREE.ShaderMaterial>(causticMaterial);
  causticRef.current = causticMaterial;

  useEffect(() => {
    return () => {
      cycloramaGeometry.dispose();
    };
  }, [cycloramaGeometry]);

  useEffect(() => {
    return () => {
      causticMaterial.dispose();
    };
  }, [causticMaterial]);

  useFrame(() => {
    const state = motionStateRef?.current;
    if (!state) {
      return;
    }
    const liftUniform = causticRef.current.uniforms['uLift'];
    const squashUniform = causticRef.current.uniforms['uSquash'];
    if (liftUniform) {
      liftUniform.value = state.lift;
    }
    if (squashUniform) {
      const sy = Math.max(0.75, state.squashY + state.pokeOffsetY * 0.45);
      squashUniform.value = 1 / Math.sqrt(sy);
    }
  });

  return (
    <group name="studio-environment">
      <color attach="background" args={['#ffd0de']} />

      {/* Seamless pastel pink cyclorama with gentle visible cove horizon for crystal refraction */}
      <mesh geometry={cycloramaGeometry} position={[0, 0, 0]} receiveShadow={false}>
        <meshStandardMaterial color="#ffc4d4" roughness={0.95} metalness={0} />
      </mesh>

      {showBackdropWordmark ? <StudioWordmarkBackdrop isPortrait={isPortrait} /> : null}

      {/* Optional single center shadow when rendering the solo hero */}
      {showCenterShadow ? (
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.004, 0]} material={causticMaterial}>
          <planeGeometry args={[5.8, 5.8]} />
        </mesh>
      ) : null}

      {/* Crystal-clear studio softbox HDRI with edge sparkle strips & rosy grazing contrast */}
      <Environment resolution={256} frames={1}>
        <color attach="background" args={['#fff2f6']} />
        {/* Primary pure-white upper-left studio softbox */}
        <Lightformer
          form="rect"
          intensity={8.2}
          color="#ffffff"
          scale={[2.1, 1.3, 1]}
          position={[-2.0, 2.7, 4.4]}
          target={[0, 1.0, 0]}
        />
        {/* Crisp left vertical edge glint for beveled crystal silhouettes */}
        <Lightformer
          form="rect"
          intensity={4.2}
          color="#ffffff"
          scale={[0.85, 3.6, 1]}
          position={[-4.2, 2.0, 4.2]}
          target={[0, 1.0, 0]}
        />
        {/* Crisp right vertical edge glint */}
        <Lightformer
          form="rect"
          intensity={4.2}
          color="#ffffff"
          scale={[0.85, 3.4, 1]}
          position={[4.2, 1.9, 4.2]}
          target={[0, 1.0, 0]}
        />
        {/* Deeper rose-pink grazing contrast panels behind sides to outline crystal edges */}
        <Lightformer
          form="rect"
          intensity={1.35}
          color="#ffb8cc"
          scale={[4.5, 4.5, 1]}
          position={[-5.2, 1.8, -3.5]}
          target={[0, 1.0, 0]}
        />
        <Lightformer
          form="rect"
          intensity={1.35}
          color="#ffb8cc"
          scale={[4.5, 4.5, 1]}
          position={[5.2, 1.8, -3.5]}
          target={[0, 1.0, 0]}
        />
        {/* Bright curved upper-left glossy rim arc */}
        <Lightformer
          form="circle"
          intensity={3.6}
          color="#fff7fa"
          scale={4.2}
          position={[-4.8, 3.6, -1.6]}
          target={[0, 1.0, 0]}
        />
        {/* Overhead soft studio canopy */}
        <Lightformer
          form="circle"
          intensity={1.8}
          color="#ffffff"
          scale={11}
          position={[0, 7.2, 0.8]}
          rotation={[Math.PI / 2, 0, 0]}
        />
        {/* Clean neutral-white back rim panel for juicy translucency */}
        <Lightformer
          form="circle"
          intensity={2.6}
          color="#fff7fb"
          scale={8.0}
          position={[0.6, 2.6, -6.5]}
          target={[0, 1.0, 0]}
        />
      </Environment>

      {/* Soft upper-left key light */}
      <directionalLight position={[-4.4, 4.6, 0.4]} intensity={0.82} color="#ffffff" />

      {/* Clean bright studio hemisphere fill */}
      <hemisphereLight args={['#ffffff', '#ffd0de', 1.25]} />

      {/* Subtle back-right glossy rim light */}
      <directionalLight position={[3.6, 2.2, -5.0]} intensity={0.55} color="#fff2f7" />
    </group>
  );
}
