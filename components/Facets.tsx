'use client';

import { useEffect, useRef } from 'react';

/**
 * The brand's low-poly triangle field, painted on a canvas (design system §06):
 * never an image, so it stays crisp at any size. Same fixed seed as the
 * prototype, so the shape is identical every time.
 */
export function paintFacets(g: CanvasRenderingContext2D, W: number, H: number, seed = 20261112) {
  let s = seed;
  const rnd = () => {
    s = (s * 16807) % 2147483647;
    return s / 2147483647;
  };
  const cell = Math.max(70, Math.min(140, W / 11));
  const cols = Math.ceil(W / cell) + 3;
  const rows = Math.ceil(H / cell) + 3;
  const P: { x: number; y: number; z: number }[][] = [];
  for (let j = 0; j < rows; j++) {
    P[j] = [];
    for (let i = 0; i < cols; i++) {
      P[j][i] = {
        x: (i - 1) * cell + (rnd() - 0.5) * cell * 0.9,
        y: (j - 1) * cell + (rnd() - 0.5) * cell * 0.9,
        z: rnd() * cell * 1.1,
      };
    }
  }
  const Lx = -0.5, Ly = -0.55, Lz = 0.67;
  const dark = [11, 30, 84];
  const light = [74, 134, 222];
  const tri = (a: typeof P[0][0], b: typeof P[0][0], c: typeof P[0][0]) => {
    const ux = b.x - a.x, uy = b.y - a.y, uz = b.z - a.z;
    const vx = c.x - a.x, vy = c.y - a.y, vz = c.z - a.z;
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const m = Math.hypot(nx, ny, nz) || 1;
    nx /= m; ny /= m; nz /= m;
    if (nz < 0) { nx = -nx; ny = -ny; nz = -nz; }
    let t = nx * Lx + ny * Ly + nz * Lz;
    t = Math.max(0, Math.min(1, (t - 0.25) / 0.75));
    const cy = (a.y + b.y + c.y) / 3 / H;
    const cx = (a.x + b.x + c.x) / 3 / W;
    t = Math.max(0, Math.min(1, t * 0.85 + (1 - cy) * 0.12 + (1 - cx) * 0.06));
    const col = `rgb(${dark.map((d, k) => Math.round(d + (light[k] - d) * t)).join(',')})`;
    g.fillStyle = col;
    g.strokeStyle = col;
    g.lineWidth = 0.6;
    g.beginPath();
    g.moveTo(a.x, a.y);
    g.lineTo(b.x, b.y);
    g.lineTo(c.x, c.y);
    g.closePath();
    g.fill();
    g.stroke();
  };
  for (let j = 0; j < rows - 1; j++) {
    for (let i = 0; i < cols - 1; i++) {
      const a = P[j][i], b = P[j][i + 1], c = P[j + 1][i], d = P[j + 1][i + 1];
      if ((i + j) % 2) { tri(a, b, d); tri(a, d, c); } else { tri(a, b, c); tri(b, d, c); }
    }
  }
}

export default function Facets({ className, seed = 20261112 }: { className?: string; seed?: number }) {
  const ref = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = ref.current;
    const parent = canvas?.parentElement;
    if (!canvas || !parent) return;
    let raf = 0;
    const paint = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const W = parent.clientWidth;
      const H = parent.clientHeight;
      if (!W || !H) return;
      canvas.width = Math.round(W * dpr);
      canvas.height = Math.round(H * dpr);
      const g = canvas.getContext('2d');
      if (!g) return;
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      paintFacets(g, W, H, seed);
    };
    const ro = new ResizeObserver(() => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(paint);
    });
    ro.observe(parent);
    paint();
    return () => {
      ro.disconnect();
      cancelAnimationFrame(raf);
    };
  }, [seed]);

  return <canvas ref={ref} className={className} aria-hidden="true" />;
}
