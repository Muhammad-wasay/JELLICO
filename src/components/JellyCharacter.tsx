import { useEffect, useLayoutEffect, useMemo, useRef, type ReactNode } from 'react';
import { useFrame, useThree, type ThreeEvent } from '@react-three/fiber';
import gsap from 'gsap';
import * as THREE from 'three';
import type {
  AccentMeshSpec,
  JellyMaterialPreset,
  SecondaryMeshSpec,
} from '../geometry/jellyGeometries';
import { createJellyCoreMaterial } from '../shaders/jellyCoreShader';
import { createCausticShadowMaterial } from '../shaders/causticShadowShader';
import {
  animateHoverState,
  releaseJellyDrag,
  triggerJellySquish,
  type JellyMotionState,
} from '../animations/jellyMotion';
import { PULL_SPLIT_THRESHOLD } from '../state/playgroundState';

export interface JellyCharacterProps {
  readonly name?: string;
  readonly geometry: THREE.BufferGeometry;
  readonly geometryCenter: THREE.Vector3;
  readonly preset: JellyMaterialPreset;
  readonly motionStateRef: React.RefObject<JellyMotionState>;
  readonly position?: readonly [number, number, number];
  readonly scale?: number;
  readonly baseFloatY?: number;
  readonly baseRotation?: readonly [number, number, number];
  readonly coreScale?: number;
  readonly useInnerCore?: boolean;
  readonly secondaryMeshes?: ReadonlyArray<SecondaryMeshSpec>;
  readonly accentMeshes?: ReadonlyArray<AccentMeshSpec>;
  readonly showFloorShadow?: boolean;
  readonly floorShadowSize?: number;
  readonly isSelected?: boolean;
  readonly isMergeTarget?: boolean;
  readonly canSplit?: boolean;
  readonly splitThreshold?: number;
  readonly dragMode?: 'spring' | 'split' | 'free' | 'tap';
  readonly keyLightPosition?: readonly [number, number, number];
  readonly onSelect?: () => void;
  readonly onSplit?: (spawnWorldPos: readonly [number, number, number]) => void;
  readonly onDragMove?: (worldPos: readonly [number, number, number]) => void;
  readonly onDragEnd?: (worldPos: readonly [number, number, number]) => 'merge' | 'settle' | void;
  readonly onDoubleClick?: () => void;
  readonly children?: ReactNode;
}

/**
 * Reusable crystal-jelly character container with:
 * - Smooth GSAP color & optical morphing on preset change (zero sudden flashing)
 * - World-space 1:1 mouse + touch dragging
 * - Organic gummy tether droplet during pull-to-split
 * - Subtle hover lift, controlled squash-and-stretch, and per-agent soft floor shadow
 */
export function JellyCharacter({
  name = 'jelly-character',
  geometry,
  geometryCenter,
  preset,
  motionStateRef,
  position = [0, 0, 0],
  scale = 1,
  baseFloatY = 0.08,
  baseRotation = [0, 0, 0],
  coreScale = 0.84,
  useInnerCore = false,
  secondaryMeshes,
  accentMeshes,
  showFloorShadow = false,
  floorShadowSize = 3.6,
  isSelected = false,
  isMergeTarget = false,
  canSplit = false,
  splitThreshold = PULL_SPLIT_THRESHOLD,
  dragMode = 'spring',
  keyLightPosition = [-4.4, 4.6, 0.4],
  onSelect,
  onSplit,
  onDragMove,
  onDragEnd,
  onDoubleClick,
  children,
}: JellyCharacterProps) {
  const { camera, size } = useThree();
  const animatedGroupRef = useRef<THREE.Group>(null);
  const shadowMeshRef = useRef<THREE.Mesh>(null);
  const tetherBeadRefs = useRef<Array<THREE.Mesh | null>>([]);
  const primaryMatRef = useRef<THREE.MeshPhysicalMaterial>(null);
  const tetherMatRef = useRef<THREE.MeshPhysicalMaterial>(null);
  const cleanupDragRef = useRef<(() => void) | null>(null);
  const isDraggingRef = useRef<boolean>(false);
  const prevHomeRef = useRef<readonly [number, number, number]>(position);
  const colorTweenTargetsRef = useRef<{ initialized: boolean }>({ initialized: false });

  const coreMaterial = useMemo(
    () => (useInnerCore ? createJellyCoreMaterial(preset, keyLightPosition) : null),
    [useInnerCore, preset, keyLightPosition]
  );

  const shadowMaterial = useMemo(
    () =>
      showFloorShadow
        ? createCausticShadowMaterial(preset.contactColor, preset.causticColor)
        : null,
    // Create once per mount so color transitions tween smoothly via uniforms.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [showFloorShadow]
  );

  const tetherGeometry = useMemo(() => new THREE.SphereGeometry(1, 20, 16), []);
  const tetherMaterial = useMemo(
    () =>
      dragMode === 'split'
        ? new THREE.MeshPhysicalMaterial({
            color: preset.color,
            transmission: 0.94,
            thickness: 0.75,
            ior: 1.48,
            roughness: 0.015,
            clearcoat: 1.0,
            clearcoatRoughness: 0.01,
            attenuationColor: preset.attenuationColor,
            attenuationDistance: preset.attenuationDistance,
            envMapIntensity: 1.65,
          })
        : null,
    // Created once per split-enabled instance; color tweens smoothly via tetherMatRef.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [dragMode]
  );

  tetherMatRef.current = tetherMaterial;

  useEffect(() => {
    return () => {
      coreMaterial?.dispose();
    };
  }, [coreMaterial]);

  useEffect(() => {
    return () => {
      shadowMaterial?.dispose();
    };
  }, [shadowMaterial]);

  useEffect(() => {
    return () => {
      tetherGeometry.dispose();
    };
  }, [tetherGeometry]);

  useEffect(() => {
    return () => {
      tetherMaterial?.dispose();
    };
  }, [tetherMaterial]);

  useEffect(() => {
    return () => {
      cleanupDragRef.current?.();
      cleanupDragRef.current = null;
      document.body.style.cursor = 'auto';
    };
  }, []);

  // Reset drag offset seamlessly whenever home position updates after a settled free-drag drop.
  useLayoutEffect(() => {
    const prev = prevHomeRef.current;
    if (prev[0] !== position[0] || prev[1] !== position[1] || prev[2] !== position[2]) {
      if (dragMode === 'free' && !isDraggingRef.current) {
        motionStateRef.current.dragX = 0;
        motionStateRef.current.dragY = 0;
      }
      prevHomeRef.current = position;
    }
  }, [position, dragMode, motionStateRef]);

  // Smoothly interpolate crystal-jelly colors and optical properties when preset morphs.
  useEffect(() => {
    const mat = primaryMatRef.current;
    const targetColor = new THREE.Color(preset.color);
    const targetAttenuation = new THREE.Color(preset.attenuationColor);
    const targetContact = new THREE.Color(preset.contactColor);
    const targetCaustic = new THREE.Color(preset.causticColor);

    if (!colorTweenTargetsRef.current.initialized) {
      colorTweenTargetsRef.current.initialized = true;
      if (mat) {
        mat.color.copy(targetColor);
        mat.attenuationColor.copy(targetAttenuation);
        mat.attenuationDistance = preset.attenuationDistance;
        mat.thickness = preset.thickness;
        mat.transmission = preset.transmission;
        mat.ior = preset.ior;
        mat.roughness = preset.roughness;
        mat.clearcoat = preset.clearcoat;
        mat.clearcoatRoughness = preset.clearcoatRoughness;
        mat.envMapIntensity = preset.envMapIntensity;
      }
      if (tetherMatRef.current) {
        tetherMatRef.current.color.copy(targetColor);
        tetherMatRef.current.attenuationColor.copy(targetAttenuation);
      }
      if (shadowMaterial) {
        const contactU = shadowMaterial.uniforms['uContactColor'];
        const causticU = shadowMaterial.uniforms['uCausticColor'];
        if (contactU) (contactU.value as THREE.Color).copy(targetContact);
        if (causticU) (causticU.value as THREE.Color).copy(targetCaustic);
      }
      return;
    }

    if (mat) {
      gsap.to(mat.color, {
        r: targetColor.r,
        g: targetColor.g,
        b: targetColor.b,
        duration: 0.55,
        ease: 'power2.inOut',
        overwrite: 'auto',
      });
      gsap.to(mat.attenuationColor, {
        r: targetAttenuation.r,
        g: targetAttenuation.g,
        b: targetAttenuation.b,
        duration: 0.55,
        ease: 'power2.inOut',
        overwrite: 'auto',
      });
      gsap.to(mat, {
        attenuationDistance: preset.attenuationDistance,
        thickness: preset.thickness,
        transmission: preset.transmission,
        ior: preset.ior,
        roughness: preset.roughness,
        clearcoat: preset.clearcoat,
        clearcoatRoughness: preset.clearcoatRoughness,
        envMapIntensity: preset.envMapIntensity,
        duration: 0.55,
        ease: 'power2.inOut',
        overwrite: 'auto',
      });
    }

    if (tetherMatRef.current) {
      gsap.to(tetherMatRef.current.color, {
        r: targetColor.r,
        g: targetColor.g,
        b: targetColor.b,
        duration: 0.55,
        ease: 'power2.inOut',
        overwrite: 'auto',
      });
      gsap.to(tetherMatRef.current.attenuationColor, {
        r: targetAttenuation.r,
        g: targetAttenuation.g,
        b: targetAttenuation.b,
        duration: 0.55,
        ease: 'power2.inOut',
        overwrite: 'auto',
      });
    }

    if (shadowMaterial) {
      const contactU = shadowMaterial.uniforms['uContactColor'];
      const causticU = shadowMaterial.uniforms['uCausticColor'];
      if (contactU) {
        gsap.to(contactU.value as THREE.Color, {
          r: targetContact.r,
          g: targetContact.g,
          b: targetContact.b,
          duration: 0.55,
          ease: 'power2.inOut',
          overwrite: 'auto',
        });
      }
      if (causticU) {
        gsap.to(causticU.value as THREE.Color, {
          r: targetCaustic.r,
          g: targetCaustic.g,
          b: targetCaustic.b,
          duration: 0.55,
          ease: 'power2.inOut',
          overwrite: 'auto',
        });
      }
    }
  }, [preset, shadowMaterial]);

  useFrame(() => {
    const group = animatedGroupRef.current;
    const state = motionStateRef.current;
    if (!group || !state) {
      return;
    }

    const sy = Math.max(
      0.72,
      state.squashY + state.pokeOffsetY * 0.45 + state.dragStretch
    );
    const sxz = 1 / Math.sqrt(sy);
    const mergeBoost = isMergeTarget ? 1.07 : 1;
    const selectBoost = isSelected ? 1.055 : 1;
    const combinedHover = state.hoverScale * mergeBoost * selectBoost * (1 + state.mergePulse);

    group.visible = state.introScale > 0.015;
    group.position.set(
      state.dragX,
      baseFloatY + state.lift + state.hoverLift + state.dragY + state.introOffsetY,
      0
    );
    group.scale.set(
      sxz * state.morphScaleX * combinedHover * state.introScale,
      sy * state.morphScaleY * combinedHover * state.introScale,
      sxz * state.morphScaleZ * combinedHover * state.introScale
    );
    group.rotation.set(
      baseRotation[0] + state.tiltX + state.dragRotX,
      baseRotation[1] + state.dragRotY + state.morphRotY,
      baseRotation[2] + state.tiltZ + state.spinZ
    );

    if (shadowMaterial && shadowMeshRef.current) {
      shadowMeshRef.current.position.x = state.dragX;
      const liftUniform = shadowMaterial.uniforms['uLift'];
      const squashUniform = shadowMaterial.uniforms['uSquash'];
      if (liftUniform) {
        liftUniform.value = Math.max(0, state.lift + state.hoverLift + state.dragY * 0.35);
      }
      if (squashUniform) {
        squashUniform.value = sxz * (isSelected ? 1.18 : 1);
      }
    }

    // 3-bead graduated glossy liquid neck connecting home anchor to dragged jelly during pull-to-split.
    const pull = state.pullRatio;
    const neckSpecs: ReadonlyArray<{ frac: number; thick: number; stretchX: number }> = [
      { frac: 0.22, thick: 0.25, stretchX: 1.25 },
      { frac: 0.52, thick: 0.14, stretchX: 1.55 },
      { frac: 0.8, thick: 0.19, stretchX: 1.15 },
    ];
    for (let i = 0; i < neckSpecs.length; i += 1) {
      const bead = tetherBeadRefs.current[i];
      const spec = neckSpecs[i];
      if (!bead || !spec) {
        continue;
      }
      if (dragMode === 'split' && pull > 0.18) {
        bead.visible = true;
        const dx = state.dragX;
        const dy = state.dragY;
        const dist = Math.hypot(dx, dy);
        const angle = Math.atan2(dy, dx);
        const tension = Math.min(1, pull);
        const thickness = spec.thick * THREE.MathUtils.lerp(1.05, i === 1 ? 0.45 : 0.72, tension);
        const span = Math.max(thickness, dist * 0.28 * spec.stretchX);
        bead.position.set(
          dx * spec.frac,
          geometryCenter.y + baseFloatY + dy * spec.frac,
          0.02
        );
        bead.rotation.set(0, 0, angle);
        bead.scale.set(span, thickness, thickness * 0.92);
      } else {
        bead.visible = false;
      }
    }
  });

  const handlePointerDown = (event: ThreeEvent<PointerEvent>): void => {
    event.stopPropagation();
    const state = motionStateRef.current;
    if (!state) {
      return;
    }

    if (dragMode === 'tap') {
      onSelect?.();
      triggerJellySquish(state);
      return;
    }

    cleanupDragRef.current?.();

    const startX = event.clientX;
    const startY = event.clientY;
    const initialDragX = state.dragX;
    const initialDragY = state.dragY;
    const initialRotY = state.dragRotY;
    const initialRotX = state.dragRotX;

    // 1:1 world units per pixel at the character's depth.
    const targetPos = new THREE.Vector3(position[0], position[1] + geometryCenter.y * scale, position[2]);
    const camDist = camera.position.distanceTo(targetPos);
    const fovRad =
      camera instanceof THREE.PerspectiveCamera
        ? THREE.MathUtils.degToRad(camera.fov)
        : Math.PI / 6;
    const worldPerPixel = (2 * camDist * Math.tan(fovRad / 2)) / Math.max(size.height, 1);
    const localPerPixel = worldPerPixel / Math.max(scale, 0.01);

    let moved = false;
    let splitFired = false;
    let lastClientX = startX;
    let lastClientY = startY;

    isDraggingRef.current = true;
    document.body.style.cursor = 'grabbing';

    gsap.killTweensOf(state, 'dragX,dragY,dragRotY,dragRotX,dragStretch,pullRatio');

    const cleanup = (): void => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
      cleanupDragRef.current = null;
      isDraggingRef.current = false;
    };

    const onPointerMove = (moveEvent: PointerEvent): void => {
      const dxPx = moveEvent.clientX - startX;
      const dyPx = moveEvent.clientY - startY;
      const distPx = Math.hypot(dxPx, dyPx);

      const stepX = (moveEvent.clientX - lastClientX) * worldPerPixel;
      const stepY = -(moveEvent.clientY - lastClientY) * worldPerPixel;
      lastClientX = moveEvent.clientX;
      lastClientY = moveEvent.clientY;

      state.velX = THREE.MathUtils.clamp(stepX * 2.4, -0.35, 0.35);
      state.velY = THREE.MathUtils.clamp(stepY * 2.4, -0.35, 0.35);

      if (distPx >= 6) {
        moved = true;
      }
      if (!moved) {
        return;
      }

      const dxWorld = dxPx * worldPerPixel;
      const dyWorld = -dyPx * worldPerPixel;
      const worldDist = Math.hypot(dxWorld, dyWorld);

      if (dragMode === 'split') {
        const pull = worldDist / splitThreshold;
        state.pullRatio = Math.min(1.2, pull);
        state.dragX = THREE.MathUtils.clamp(dxWorld * 0.72, -1.45, 1.45) / Math.max(scale, 0.01);
        state.dragY = THREE.MathUtils.clamp(dyWorld * 0.58, -0.95, 1.25) / Math.max(scale, 0.01);
        state.dragRotY = THREE.MathUtils.clamp(dxWorld * 0.32, -0.45, 0.45);
        state.dragRotX = THREE.MathUtils.clamp(-dyWorld * 0.24, -0.35, 0.35);
        state.dragStretch = Math.min(0.11, pull * 0.09);

        if (canSplit && !splitFired && worldDist >= splitThreshold) {
          splitFired = true;
          cleanup();
          document.body.style.cursor = 'auto';
          const spawnPos: readonly [number, number, number] = [
            position[0] + dxWorld,
            Math.max(0.08, position[1] + dyWorld),
            position[2],
          ];
          releaseJellyDrag(state);
          onSplit?.(spawnPos);
        }
        return;
      }

      if (dragMode === 'free') {
        const nextLocalX = initialDragX + dxPx * localPerPixel;
        const nextLocalY = initialDragY + -dyPx * localPerPixel;
        const clampedWorldX = THREE.MathUtils.clamp(position[0] + nextLocalX * scale, -4.0, 4.0);
        const clampedWorldY = THREE.MathUtils.clamp(position[1] + nextLocalY * scale, 0.04, 3.2);

        state.dragX = (clampedWorldX - position[0]) / Math.max(scale, 0.01);
        state.dragY = (clampedWorldY - position[1]) / Math.max(scale, 0.01);
        state.dragRotY = THREE.MathUtils.clamp(initialRotY + state.velX * 0.9, -0.38, 0.38);
        state.dragRotX = THREE.MathUtils.clamp(initialRotX - state.velY * 0.7, -0.28, 0.28);
        state.dragStretch = Math.min(0.06, Math.hypot(state.velX, state.velY) * 0.22);

        onDragMove?.([clampedWorldX, clampedWorldY, position[2]]);
        return;
      }

      // Default spring drag (Phase 1 compatibility)
      const normX = dxPx / 220;
      const normY = -dyPx / 220;
      state.dragX = THREE.MathUtils.clamp(initialDragX + normX * 0.38, -0.38, 0.38);
      state.dragY = THREE.MathUtils.clamp(initialDragY + normY * 0.28, -0.28, 0.28);
      state.dragRotY = THREE.MathUtils.clamp(initialRotY + normX * 0.78, -0.75, 0.75);
      state.dragRotX = THREE.MathUtils.clamp(initialRotX - normY * 0.48, -0.45, 0.45);
      state.dragStretch = Math.min(0.08, (distPx / 220) * 0.14);
    };

    const onPointerUp = (): void => {
      cleanup();
      document.body.style.cursor = 'auto';
      if (!moved) {
        onSelect?.();
        triggerJellySquish(state);
        return;
      }

      if (dragMode === 'free') {
        const finalWorldPos: readonly [number, number, number] = [
          position[0] + state.dragX * scale,
          position[1] + state.dragY * scale,
          position[2],
        ];
        const outcome = onDragEnd?.(finalWorldPos);
        if (outcome !== 'merge') {
          gsap.to(state, {
            dragRotY: 0,
            dragRotX: 0,
            dragStretch: 0,
            velX: 0,
            velY: 0,
            duration: 0.48,
            ease: 'elastic.out(0.95, 0.46)',
            overwrite: 'auto',
          });
        }
        return;
      }

      releaseJellyDrag(state);
    };

    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);
    cleanupDragRef.current = cleanup;
  };

  const handleDoubleClick = (event: ThreeEvent<MouseEvent>): void => {
    event.stopPropagation();
    onDoubleClick?.();
  };

  const pointerHandlers = {
    onPointerDown: handlePointerDown,
    onDoubleClick: handleDoubleClick,
    onPointerOver: () => {
      animateHoverState(motionStateRef.current, true);
      if (!isDraggingRef.current) {
        document.body.style.cursor = dragMode === 'tap' ? 'pointer' : 'grab';
      }
    },
    onPointerOut: () => {
      animateHoverState(motionStateRef.current, false);
      if (!isDraggingRef.current) {
        document.body.style.cursor = 'auto';
      }
    },
  };

  return (
    <group
      name={name}
      position={[position[0], position[1], position[2]]}
      scale={scale}
    >
      {shadowMaterial ? (
        <mesh
          ref={shadowMeshRef}
          rotation={[-Math.PI / 2, 0, 0]}
          position={[0, 0.004 - position[1] / Math.max(scale, 0.01), 0]}
          material={shadowMaterial}
        >
          <planeGeometry args={[floorShadowSize, floorShadowSize]} />
        </mesh>
      ) : null}

      {/* 3-bead graduated translucent liquid neck visible while pulling primary to split */}
      {dragMode === 'split' && tetherMaterial
        ? [0, 1, 2].map((idx) => (
            <mesh
              key={`tether-${idx}`}
              ref={(el) => {
                tetherBeadRefs.current[idx] = el;
              }}
              geometry={tetherGeometry}
              material={tetherMaterial}
              visible={false}
            />
          ))
        : null}

      <group ref={animatedGroupRef}>
        {coreMaterial ? (
          <mesh
            name={`${name}-core`}
            geometry={geometry}
            material={coreMaterial}
            position={[
              geometryCenter.x * (1 - coreScale),
              geometryCenter.y * (1 - coreScale),
              geometryCenter.z * (1 - coreScale),
            ]}
            scale={coreScale}
            castShadow={false}
            receiveShadow={false}
          />
        ) : null}

        {/* Primary crystal-clear glossy jelly body */}
        <mesh
          name={`${name}-shell`}
          geometry={geometry}
          castShadow={false}
          receiveShadow={false}
          {...pointerHandlers}
        >
          <meshPhysicalMaterial
            ref={primaryMatRef}
            color={preset.color}
            transmission={preset.transmission}
            thickness={preset.thickness}
            ior={preset.ior}
            roughness={preset.roughness}
            metalness={0}
            clearcoat={preset.clearcoat}
            clearcoatRoughness={preset.clearcoatRoughness}
            attenuationColor={preset.attenuationColor}
            attenuationDistance={preset.attenuationDistance}
            sheen={preset.sheen}
            sheenColor={preset.sheenColor}
            sheenRoughness={preset.sheenRoughness}
            specularColor={preset.specularColor}
            specularIntensity={preset.specularIntensity}
            envMapIntensity={preset.envMapIntensity}
          />
        </mesh>

        {/* Secondary translucent structural sub-parts (lens, hub, ferrule) */}
        {secondaryMeshes?.map((sub) => {
          const mat: JellyMaterialPreset = {
            ...preset,
            ...sub.materialOverrides,
          };
          return (
            <mesh
              key={sub.id}
              name={sub.id}
              geometry={sub.geometry}
              position={sub.position ? [sub.position[0], sub.position[1], sub.position[2]] : undefined}
              rotation={sub.rotation ? [sub.rotation[0], sub.rotation[1], sub.rotation[2]] : undefined}
              castShadow={false}
              receiveShadow={false}
              {...pointerHandlers}
            >
              <meshPhysicalMaterial
                color={mat.color}
                transmission={mat.transmission}
                thickness={mat.thickness}
                ior={mat.ior}
                roughness={mat.roughness}
                metalness={0}
                clearcoat={mat.clearcoat}
                clearcoatRoughness={mat.clearcoatRoughness}
                attenuationColor={mat.attenuationColor}
                attenuationDistance={mat.attenuationDistance}
                sheen={mat.sheen}
                sheenColor={mat.sheenColor}
                sheenRoughness={mat.sheenRoughness}
                specularColor={mat.specularColor}
                specularIntensity={mat.specularIntensity}
                envMapIntensity={mat.envMapIntensity}
              />
            </mesh>
          );
        })}

        {/* Non-transmissive glossy accents (paint drops, page lines, lead tip) */}
        {accentMeshes?.map((acc) => (
          <mesh
            key={acc.id}
            name={acc.id}
            geometry={acc.geometry}
            position={[acc.position[0], acc.position[1], acc.position[2]]}
            rotation={acc.rotation ? [acc.rotation[0], acc.rotation[1], acc.rotation[2]] : undefined}
            renderOrder={1}
          >
            <meshPhysicalMaterial
              color={acc.color}
              roughness={acc.roughness ?? 0.06}
              metalness={0}
              clearcoat={acc.clearcoat ?? 1.0}
              clearcoatRoughness={0.04}
              envMapIntensity={0.65}
              transparent
              opacity={acc.opacity ?? 0.94}
              depthWrite
            />
          </mesh>
        ))}

        {children}
      </group>
    </group>
  );
}
