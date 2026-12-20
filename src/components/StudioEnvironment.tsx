import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { Environment, Lightformer } from '@react-three/drei';
import gsap from 'gsap';
import * as THREE from 'three';
import { prefersReducedMotion, type JellyMotionState } from '../animations/jellyMotion';
import { createCausticShadowMaterial } from '../shaders/causticShadowShader';
import { StudioWordmarkBackdrop } from './StudioWordmarkBackdrop';

export interface StudioEnvironmentProps {
  readonly motionStateRef?: React.RefObject<JellyMotionState>;
  readonly backgroundColor?: string;
  readonly floorColor?: string;
  readonly contactColor?: string;
  readonly causticColor?: string;
  readonly showCenterShadow?: boolean;
  readonly floatingAir?: boolean;
  readonly showBackdropWordmark?: boolean;
  readonly backdropText?: string;
  readonly backdropColor?: string;
  readonly backdropYOffset?: number;
  readonly backdropWidthScale?: number;
  readonly opaqueWordmark?: boolean;
  readonly isPortrait?: boolean;
}

/**
 * Generates a smooth seamless cyclorama ("infinity cove") curving from a flat
 * studio floor into a vertical backdrop wall (used only when floatingAir is false).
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
  backgroundColor = '#ffb8cd',
  floorColor,
  contactColor = '#df4d7a',
  causticColor = '#ff7ca4',
  showCenterShadow = false,
  floatingAir = false,
  showBackdropWordmark = false,
  backdropText = 'Jellico',
  backdropColor = '#fffdf8',
  backdropYOffset,
  backdropWidthScale = 1,
  opaqueWordmark = true,
  isPortrait = false,
}: StudioEnvironmentProps) {
  const cycloramaGeometry = useMemo(
    () => (floatingAir ? null : createCycloramaGeometry()),
    [floatingAir]
  );
  const causticMaterial = useMemo(
    () =>
      showCenterShadow && !floatingAir
        ? createCausticShadowMaterial(contactColor, causticColor)
        : null,
    [showCenterShadow, floatingAir, contactColor, causticColor]
  );

  const initialBgRef = useRef<string>(backgroundColor);
  const bgColorRef = useRef<THREE.Color>(null);
  const floorMatRef = useRef<THREE.MeshStandardMaterial>(null);
  const bgInitializedRef = useRef<boolean>(false);
  const causticRef = useRef<THREE.ShaderMaterial | null>(causticMaterial);
  causticRef.current = causticMaterial;

  const targetFloorColor = floorColor ?? backgroundColor;

  useEffect(() => {
    const bg = bgColorRef.current;
    const floorMat = floorMatRef.current;
    const nextBg = new THREE.Color(backgroundColor);
    const nextFloor = new THREE.Color(targetFloorColor);

    if (!bgInitializedRef.current || prefersReducedMotion()) {
      bgInitializedRef.current = true;
      bg?.copy(nextBg);
      floorMat?.color.copy(nextFloor);
      return;
    }

    if (bg) {
      gsap.to(bg, {
        r: nextBg.r,
        g: nextBg.g,
        b: nextBg.b,
        duration: 0.78,
        ease: 'power2.inOut',
        overwrite: 'auto',
      });
    }
    if (floorMat) {
      gsap.to(floorMat.color, {
        r: nextFloor.r,
        g: nextFloor.g,
        b: nextFloor.b,
        duration: 0.78,
        ease: 'power2.inOut',
        overwrite: 'auto',
      });
    }
  }, [backgroundColor, targetFloorColor]);

  useEffect(() => {
    return () => {
      cycloramaGeometry?.dispose();
    };
  }, [cycloramaGeometry]);

  useEffect(() => {
    return () => {
      causticMaterial?.dispose();
    };
  }, [causticMaterial]);

  useFrame(() => {
    const state = motionStateRef?.current;
    const mat = causticRef.current;
    if (!state || !mat) {
      return;
    }
    const liftUniform = mat.uniforms['uLift'];
    const squashUniform = mat.uniforms['uSquash'];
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
      <color ref={bgColorRef} attach="background" args={[initialBgRef.current]} />

      {/* Ground cyclorama only when floatingAir is disabled */}
      {!floatingAir && cycloramaGeometry ? (
        <mesh geometry={cycloramaGeometry} position={[0, 0, 0]} receiveShadow={false}>
          <meshStandardMaterial
            ref={floorMatRef}
            color={targetFloorColor}
            roughness={0.95}
            metalness={0}
          />
        </mesh>
      ) : null}

      {showBackdropWordmark ? (
        <StudioWordmarkBackdrop
          text={backdropText}
          color={backdropColor}
          isPortrait={isPortrait}
          yOffset={backdropYOffset}
          widthScale={backdropWidthScale}
          opaqueRefract={opaqueWordmark}
        />
      ) : null}

      {showCenterShadow && !floatingAir && causticMaterial ? (
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.004, 0]} material={causticMaterial}>
          <planeGeometry args={[5.8, 5.8]} />
        </mesh>
      ) : null}

      {/* Neutral crystal-clear softbox HDRI so every theme color refracts cleanly */}
      <Environment resolution={256} frames={1}>
        <color attach="background" args={['#fafbfe']} />
        {/* Primary pure-white upper-left studio softbox */}
        <Lightformer
          form="rect"
          intensity={8.4}
          color="#ffffff"
          scale={[2.15, 1.35, 1]}
          position={[-2.0, 2.75, 4.4]}
          target={[0, 1.0, 0]}
        />
        {/* Crisp left vertical edge glint */}
        <Lightformer
          form="rect"
          intensity={4.5}
          color="#ffffff"
          scale={[0.82, 3.8, 1]}
          position={[-4.2, 2.0, 4.2]}
          target={[0, 1.0, 0]}
        />
        {/* Crisp right vertical edge glint */}
        <Lightformer
          form="rect"
          intensity={4.4}
          color="#ffffff"
          scale={[0.82, 3.6, 1]}
          position={[4.2, 1.9, 4.2]}
          target={[0, 1.0, 0]}
        />
        {/* Subtle neutral grazing contrast panels behind sides to outline crystal edges */}
        <Lightformer
          form="rect"
          intensity={1.25}
          color="#e4e8f2"
          scale={[4.6, 4.6, 1]}
          position={[-5.2, 1.8, -3.5]}
          target={[0, 1.0, 0]}
        />
        <Lightformer
          form="rect"
          intensity={1.25}
          color="#e4e8f2"
          scale={[4.6, 4.6, 1]}
          position={[5.2, 1.8, -3.5]}
          target={[0, 1.0, 0]}
        />
        {/* Bright curved upper-left glossy rim arc */}
        <Lightformer
          form="circle"
          intensity={3.9}
          color="#ffffff"
          scale={4.4}
          position={[-4.8, 3.6, -1.6]}
          target={[0, 1.0, 0]}
        />
        {/* Overhead soft studio canopy */}
        <Lightformer
          form="circle"
          intensity={1.9}
          color="#ffffff"
          scale={11.5}
          position={[0, 7.2, 0.8]}
          rotation={[Math.PI / 2, 0, 0]}
        />
        {/* Clean neutral-white back rim panel for crisp text refraction */}
        <Lightformer
          form="circle"
          intensity={2.9}
          color="#ffffff"
          scale={8.4}
          position={[0.6, 2.6, -6.5]}
          target={[0, 1.0, 0]}
        />
      </Environment>

      {/* Soft upper-left key light */}
      <directionalLight position={[-4.4, 4.6, 0.4]} intensity={0.84} color="#ffffff" />

      {/* Clean bright neutral hemisphere fill */}
      <hemisphereLight args={['#ffffff', '#f5f6fb', 1.28]} />

      {/* Subtle back-right glossy rim light */}
      <directionalLight position={[3.6, 2.2, -5.0]} intensity={0.58} color="#ffffff" />
    </group>
  );
}
