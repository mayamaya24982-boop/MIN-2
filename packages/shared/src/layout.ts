import type { Anchor, HudComponent } from './ui.ts';

/** Reference canvas that all studio coordinates are authored against. */
export const REFERENCE = { width: 1920, height: 1080 } as const;

export const anchorFactors = (anchor: Anchor): [number, number] => {
  const [v, h] = anchor.split('-') as ['top' | 'middle' | 'bottom', 'left' | 'center' | 'right'];
  return [h === 'left' ? 0 : h === 'center' ? 0.5 : 1, v === 'top' ? 0 : v === 'middle' ? 0.5 : 1];
};

export type Rect = { left: number; top: number; width: number; height: number; scale: number };

/**
 * Places a component on a viewport of any size. Offsets and sizes scale uniformly with the viewport,
 * anchors stick to the edges. The Fabric client implements the same formula (HudLayout.java).
 */
export function resolveRect(c: Pick<HudComponent, 'anchor' | 'x' | 'y' | 'width' | 'height' | 'scale'>, viewportW: number, viewportH: number): Rect {
  const s = Math.min(viewportW / REFERENCE.width, viewportH / REFERENCE.height);
  const [fx, fy] = anchorFactors(c.anchor);
  const width = c.width * c.scale * s;
  const height = c.height * c.scale * s;
  return { left: fx * viewportW - fx * width + c.x * s, top: fy * viewportH - fy * height + c.y * s, width, height, scale: c.scale * s };
}

/** Inverse of resolveRect for drag and drop: new x/y (reference units) for a component moved to left/top. */
export function offsetsFromRect(c: Pick<HudComponent, 'anchor' | 'width' | 'height' | 'scale'>, left: number, top: number, viewportW: number, viewportH: number) {
  const s = Math.min(viewportW / REFERENCE.width, viewportH / REFERENCE.height);
  const [fx, fy] = anchorFactors(c.anchor);
  const width = c.width * c.scale * s;
  const height = c.height * c.scale * s;
  return { x: Math.round((left - fx * viewportW + fx * width) / s), y: Math.round((top - fy * viewportH + fy * height) / s) };
}
