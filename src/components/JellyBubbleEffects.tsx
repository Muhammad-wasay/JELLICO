import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import gsap from 'gsap';
import * as THREE from 'three';
import { prefersReducedMotion } from '../animations/jellyMotion';

export interface SplitBurstEvent {
  readonly id: number;
  readonly origin: readonly [number, number, number];
  readonly target: readonly [number, number, number];
  readonly color: string;
  readonly attenuationColor: string;
}

export interface AmbientJellyDropletsProps {
  readonly center?: readonly [number, number, number];
  readonly color: string;
  readonly attenuationColor: string;
  readonly radius?: number;
}

export interface SplitBubbleBurstProps {
  readonly event: SplitBurstEvent | null;
}

interface DropletOrbit {
  readonly baseAngle: number;
  readonly orbitRadiusX: number;
  readonly orbitRadiusY: number;
  readonly zOffset: number;
  readonly speed: number;
  readonly size: number;
  readonly phase: number;
}

const AMBIENT_ORBITS: ReadonlyArray<DropletOrbit> = [
  { baseAngle: 0.55, orbitRadiusX: 1.56, orbitRadiusY: 0.48, zOffset: 0.22, speed: 0.55, size: 0.085, phase: 0.0 },
  { baseAngle: 2.35, orbitRadiusX: 1.62, orbitRadiusY: 0.56, zOffset: -0.18, speed: 0.46, size: 0.068, phase: 1.8 },
  { baseAngle: 3.92, orbitRadiusX: 1.48, orbitRadiusY: 0.44, zOffset: 0.34, speed: 0.64, size: 0.056, phase: 3.1 },
  { baseAngle: 5.25, orbitRadiusX: 1.72, orbitRadiusY: 0.62, zOffset: -0.26, speed: 0.42, size: 0.072, phase: 4.5 },
];

const NECK_BEADS = 5;
const POP_BUBBLES = 6;
const POP_ANGLES: ReadonlyArray<number> = [0.22, 1.18, 2.05, 3.02, 4.18, 5.25];
const POP_RADII: ReadonlyArray<number> = [0.58, 0.72, 0.52, 0.68, 0.61, 0.55];
const POP_SIZES: ReadonlyArray<number> = [0.095, 0.065, 0.082, 0.07, 0.088, 0.058];

function useSharedCrystalAssets(color: string, attenuationColor: string) {
  const initialColorRef = useRef<string>(color);
  const initialAttenuationRef = useRef<string>(attenuationColor);
  const initializedRef = useRef<boolean>(false);

  const geometry = useMemo(() => new THREE.SphereGeometry(1, 20, 16), []);
  // Created once without transmission so role switches never trigger shader recompilation.
  const material = useMemo(
    () =>
      new THREE.MeshPhysicalMaterial({
        color: initialColorRef.current,
        attenuationColor: initialAttenuationRef.current,
        transparent: true,
        opacity: 0.82,
        roughness: 0.02,
        metalness: 0,
        clearcoat: 1.0,
        clearcoatRoughness: 0.01,
        envMapIntensity: 1.75,
        depthWrite: false,
      }),
    []
  );

  useEffect(() => {
    const nextColor = new THREE.Color(color);
    const nextAtten = new THREE.Color(attenuationColor);
    if (!initializedRef.current || prefersReducedMotion()) {
      initializedRef.current = true;
      material.color.copy(nextColor);
      material.attenuationColor.copy(nextAtten);
      return;
    }
    gsap.to(material.color, {
      r: nextColor.r,
      g: nextColor.g,
      b: nextColor.b,
      duration: 0.55,
      ease: 'power2.inOut',
      overwrite: 'auto',
    });
    gsap.to(material.attenuationColor, {
      r: nextAtten.r,
      g: nextAtten.g,
      b: nextAtten.b,
      duration: 0.55,
      ease: 'power2.inOut',
      overwrite: 'auto',
    });
  }, [color, attenuationColor, material]);

  useEffect(() => {
    return () => {
      geometry.dispose();
    };
  }, [geometry]);

  useEffect(() => {
    return () => {
      material.dispose();
    };
  }, [material]);

  return { geometry, material };
}

/**
 * Tiny glossy crystal droplets drifting gently around the floating hero agent.
 */
export function AmbientJellyDroplets({
  center = [0, 0.95, 0],
  color,
  attenuationColor,
  radius = 1,
}: AmbientJellyDropletsProps) {
  const dropletRefs = useRef<Array<THREE.Mesh | null>>([]);
  const { geometry, material } = useSharedCrystalAssets(color, attenuationColor);
  const reduced = prefersReducedMotion();

  useFrame(({ clock }) => {
    if (reduced) {
      return;
    }
    const t = clock.getElapsedTime();
    for (let i = 0; i < AMBIENT_ORBITS.length; i += 1) {
      const mesh = dropletRefs.current[i];
      const orbit = AMBIENT_ORBITS[i];
      if (!mesh || !orbit) {
        continue;
      }
      const angle = orbit.baseAngle + Math.sin(t * orbit.speed * 0.45 + orbit.phase) * 0.24;
      const bob = Math.sin(t * orbit.speed * 1.4 + orbit.phase) * 0.14;
      mesh.position.set(
        center[0] + Math.cos(angle) * orbit.orbitRadiusX * radius,
        center[1] + Math.sin(angle) * orbit.orbitRadiusY * radius + bob,
        center[2] + orbit.zOffset
      );
      const pulse = 1 + Math.sin(t * 2.1 + orbit.phase) * 0.1;
      mesh.scale.set(
        orbit.size * pulse,
        orbit.size * (2 - pulse),
        orbit.size * pulse
      );
    }
  });

  if (reduced) {
    return null;
  }

  return (
    <group name="ambient-jelly-droplets">
      {AMBIENT_ORBITS.map((orbit, idx) => (
        <mesh
          key={idx}
          ref={(el) => {
            dropletRefs.current[idx] = el;
          }}
          geometry={geometry}
          material={material}
          position={[
            center[0] + Math.cos(orbit.baseAngle) * orbit.orbitRadiusX * radius,
            center[1] + Math.sin(orbit.baseAngle) * orbit.orbitRadiusY * radius,
            center[2] + orbit.zOffset,
          ]}
          scale={[orbit.size, orbit.size, orbit.size]}
        />
      ))}
    </group>
  );
}

/**
 * Multi-bead tapered glossy liquid neck pinching off + radial crystal pop-bubbles
 * triggered whenever a sub-agent splits out of its parent.
 */
export function SplitBubbleBurst({ event }: SplitBubbleBurstProps) {
  const neckRefs = useRef<Array<THREE.Mesh | null>>([]);
  const popRefs = useRef<Array<THREE.Mesh | null>>([]);
  const startTimeRef = useRef<number | null>(null);
  const lastEventIdRef = useRef<number | null>(null);

  const color = event?.color ?? '#ff85a6';
  const attenuationColor = event?.attenuationColor ?? '#f0083e';
  const { geometry, material } = useSharedCrystalAssets(color, attenuationColor);
  const reduced = prefersReducedMotion();

  useFrame(({ clock }) => {
    if (!event || reduced) {
      for (const mesh of neckRefs.current) {
        if (mesh) {
          mesh.visible = false;
        }
      }
      for (const mesh of popRefs.current) {
        if (mesh) {
          mesh.visible = false;
        }
      }
      return;
    }

    if (lastEventIdRef.current !== event.id) {
      lastEventIdRef.current = event.id;
      startTimeRef.current = clock.getElapsedTime();
    }

    const startTime = startTimeRef.current ?? clock.getElapsedTime();
    const elapsed = clock.getElapsedTime() - startTime;
    const neckDuration = 0.58;
    const popDuration = 0.82;

    const ox = event.origin[0];
    const oy = event.origin[1];
    const oz = event.origin[2];
    const tx = event.target[0];
    const ty = event.target[1];
    const tz = event.target[2];

    const dx = tx - ox;
    const dy = ty - oy;
    const dz = tz - oz;
    const midX = (ox + tx) * 0.5;
    const midY = (oy + ty) * 0.5 + 0.18;
    const midZ = (oz + tz) * 0.5 + 0.15;

    const neckT = Math.min(1, elapsed / neckDuration);
    const neckActive = neckT < 1;
    const pinchCurve = neckActive ? Math.sin(neckT * Math.PI) : 0;

    for (let i = 0; i < NECK_BEADS; i += 1) {
      const mesh = neckRefs.current[i];
      if (!mesh) {
        continue;
      }
      if (!neckActive || pinchCurve <= 0.02) {
        mesh.visible = false;
        continue;
      }
      const u = (i + 1) / (NECK_BEADS + 1);
      const snapPull = neckT > 0.52 ? (neckT - 0.52) / 0.48 : 0;
      const pulledU =
        u < 0.5
          ? THREE.MathUtils.lerp(u, 0.08, snapPull)
          : THREE.MathUtils.lerp(u, 0.92, snapPull);
      const reach = Math.min(1, neckT * 1.45);
      const x = ox + dx * pulledU * reach;
      const y = oy + dy * pulledU * reach + Math.sin(pulledU * Math.PI) * 0.16;
      const z = oz + dz * pulledU * reach + 0.08;

      const taper = 1 - Math.sin(u * Math.PI) * 0.52;
      const r = (0.12 * taper + 0.03) * pinchCurve;
      mesh.visible = true;
      mesh.position.set(x, y, z);
      mesh.scale.set(r * 1.35, r * 0.85, r * 0.92);
      mesh.rotation.z = Math.atan2(dy, dx);
    }

    const popT = Math.min(1, elapsed / popDuration);
    const popActive = popT < 1;

    for (let i = 0; i < POP_BUBBLES; i += 1) {
      const mesh = popRefs.current[i];
      if (!mesh) {
        continue;
      }
      if (!popActive) {
        mesh.visible = false;
        continue;
      }
      const angle = POP_ANGLES[i] ?? 0;
      const radius = (POP_RADII[i] ?? 0.6) * (1 - Math.pow(1 - popT, 2.2));
      const baseSize = POP_SIZES[i] ?? 0.07;
      const scaleCurve = Math.sin(popT * Math.PI) * (1 - popT * 0.35);

      mesh.visible = scaleCurve > 0.03;
      mesh.position.set(
        midX + Math.cos(angle) * radius,
        midY + Math.sin(angle) * radius + popT * 0.24,
        midZ + Math.sin(angle * 2) * 0.16
      );
      const s = baseSize * (0.4 + scaleCurve * 1.15);
      mesh.scale.set(s, s * (1 + Math.sin(popT * 10 + i) * 0.08), s);
    }
  });

  if (!event || reduced) {
    return null;
  }

  return (
    <group name="split-bubble-burst">
      {Array.from({ length: NECK_BEADS }).map((_, idx) => (
        <mesh
          key={`neck-${idx}`}
          ref={(el) => {
            neckRefs.current[idx] = el;
          }}
          geometry={geometry}
          material={material}
          visible={false}
        />
      ))}
      {Array.from({ length: POP_BUBBLES }).map((_, idx) => (
        <mesh
          key={`pop-${idx}`}
          ref={(el) => {
            popRefs.current[idx] = el;
          }}
          geometry={geometry}
          material={material}
          visible={false}
        />
      ))}
    </group>
  );
}
