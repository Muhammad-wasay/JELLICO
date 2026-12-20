import { useEffect, useMemo } from 'react';
import * as THREE from 'three';

export interface StudioWordmarkBackdropProps {
  readonly text?: string;
  readonly color?: string;
  readonly isPortrait?: boolean;
  readonly yOffset?: number;
  readonly widthScale?: number;
  readonly opaqueRefract?: boolean;
}

const CANVAS_WIDTH = 2048;
const CANVAS_HEIGHT = 720;
const MAX_FONT_PX = 470;
const TARGET_TEXT_WIDTH = 1860;

function drawWordmark(canvas: HTMLCanvasElement, text: string, color: string): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return;
  }
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  const label = text.trim() || 'Jellico';

  // Fit font size dynamically so both short ("9 am") and wide ("Automation") labels stay crisp.
  let fontSize = MAX_FONT_PX;
  ctx.font = `700 ${fontSize}px "Fredoka", ui-rounded, system-ui, sans-serif`;
  const measured = ctx.measureText(label).width;
  if (measured > TARGET_TEXT_WIDTH && measured > 0) {
    fontSize = Math.floor((fontSize * TARGET_TEXT_WIDTH) / measured);
  }
  ctx.font = `700 ${fontSize}px "Fredoka", ui-rounded, system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = color;
  ctx.fillText(label, canvas.width / 2, canvas.height / 2 + fontSize * 0.03);
}

/**
 * Giant bold rounded backdrop plane behind floating jelly characters.
 * When `opaqueRefract` is true, alpha-tested opaque creamy-white pixels are written
 * into Three.js's transmissionSamplerMap so glossy jellies visibly refract the text
 * with zero dark eye-blotch artifacts.
 */
export function StudioWordmarkBackdrop({
  text = 'Jellico',
  color = '#fffdf8',
  isPortrait = false,
  yOffset,
  widthScale = 1,
  opaqueRefract = true,
}: StudioWordmarkBackdropProps) {
  const { canvas, texture } = useMemo(() => {
    const offscreen = document.createElement('canvas');
    offscreen.width = CANVAS_WIDTH;
    offscreen.height = CANVAS_HEIGHT;

    const tex = new THREE.CanvasTexture(offscreen);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    tex.needsUpdate = true;
    return { canvas: offscreen, texture: tex };
  }, []);

  useEffect(() => {
    drawWordmark(canvas, text, color);
    texture.needsUpdate = true;

    let active = true;
    const fonts = document.fonts;
    if (fonts && typeof fonts.ready?.then === 'function') {
      void fonts.ready.then(() => {
        if (!active) {
          return;
        }
        drawWordmark(canvas, text, color);
        texture.needsUpdate = true;
      });
    }
    return () => {
      active = false;
    };
  }, [canvas, texture, text, color]);

  useEffect(() => {
    return () => {
      texture.dispose();
    };
  }, [texture]);

  const planeW = (isPortrait ? 4.35 : 7.4) * widthScale;
  const planeH = planeW * (CANVAS_HEIGHT / CANVAS_WIDTH);
  const posY = yOffset ?? (isPortrait ? 1.18 : 1.06);

  return (
    <mesh
      name="studio-wordmark-backdrop"
      position={[0, posY, -1.55]}
      renderOrder={0}
    >
      <planeGeometry args={[planeW, planeH]} />
      {opaqueRefract ? (
        <meshBasicMaterial
          map={texture}
          alphaTest={0.45}
          transparent={false}
          depthWrite
          depthTest
          toneMapped={false}
        />
      ) : (
        <meshBasicMaterial
          map={texture}
          transparent
          depthWrite={false}
          depthTest
          opacity={0.28}
          toneMapped={false}
        />
      )}
    </mesh>
  );
}
