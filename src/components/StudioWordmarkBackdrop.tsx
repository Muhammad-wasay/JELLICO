import { useEffect, useMemo } from 'react';
import * as THREE from 'three';

export interface StudioWordmarkBackdropProps {
  readonly isPortrait?: boolean;
}

const CANVAS_WIDTH = 2048;
const CANVAS_HEIGHT = 640;
const WORDMARK_TEXT = 'Jellico';
const WORDMARK_COLOR = '#94264d';

function drawWordmark(canvas: HTMLCanvasElement): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return;
  }
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.font = '700 410px "Fredoka", ui-rounded, system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = WORDMARK_COLOR;
  ctx.fillText(WORDMARK_TEXT, canvas.width / 2, canvas.height / 2 + 12);
}

/**
 * Alpha-tested burgundy wordmark plane positioned behind the hero jelly so
 * the crystal-clear transmission pass physically refracts the letterforms.
 */
export function StudioWordmarkBackdrop({
  isPortrait = false,
}: StudioWordmarkBackdropProps) {
  const { canvas, texture } = useMemo(() => {
    const offscreen = document.createElement('canvas');
    offscreen.width = CANVAS_WIDTH;
    offscreen.height = CANVAS_HEIGHT;
    drawWordmark(offscreen);

    const tex = new THREE.CanvasTexture(offscreen);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    tex.needsUpdate = true;
    return { canvas: offscreen, texture: tex };
  }, []);

  useEffect(() => {
    let active = true;
    const fonts = document.fonts;
    if (fonts && typeof fonts.ready?.then === 'function') {
      void fonts.ready.then(() => {
        if (!active) {
          return;
        }
        drawWordmark(canvas);
        texture.needsUpdate = true;
      });
    }
    return () => {
      active = false;
    };
  }, [canvas, texture]);

  useEffect(() => {
    return () => {
      texture.dispose();
    };
  }, [texture]);

  return (
    <mesh
      name="studio-wordmark-backdrop"
      position={[0, isPortrait ? 1.54 : 1.16, -1.65]}
      renderOrder={0}
    >
      <planeGeometry args={isPortrait ? [4.2, 1.3] : [6.8, 2.1]} />
      <meshBasicMaterial
        map={texture}
        transparent
        depthWrite={false}
        depthTest
        opacity={0.22}
        toneMapped={false}
      />
    </mesh>
  );
}
