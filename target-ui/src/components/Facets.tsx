import { useEffect, useRef } from "react";

/** Low-poly blue facets painted on <canvas>: deterministic seed, crisp at any size. */
export function Facets({ className = "", seed = 20261112 }: { className?: string; seed?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const cv = ref.current!;
    const paint = () => {
      const r = cv.getBoundingClientRect(); if (!r.width || !r.height) return;
      const dpr = Math.min(2, devicePixelRatio || 1);
      cv.width = Math.round(r.width * dpr); cv.height = Math.round(r.height * dpr);
      const g = cv.getContext("2d")!; g.setTransform(dpr, 0, 0, dpr, 0, 0);
      let s = seed; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
      const W = r.width, H = r.height;
      const cell = Math.max(70, Math.min(140, W / 11)), cols = Math.ceil(W / cell) + 3, rows = Math.ceil(H / cell) + 3;
      const P: { x: number; y: number; z: number }[][] = [];
      for (let j = 0; j < rows; j++) { P[j] = []; for (let i = 0; i < cols; i++) P[j][i] = { x: (i - 1) * cell + (rnd() - 0.5) * cell * 0.9, y: (j - 1) * cell + (rnd() - 0.5) * cell * 0.9, z: rnd() * cell * 1.1 }; }
      const dark = [11, 30, 84], light = [74, 134, 222];
      type V = { x: number; y: number; z: number };
      const tri = (a: V, b: V, c: V) => {
        const ux = b.x - a.x, uy = b.y - a.y, uz = b.z - a.z, vx = c.x - a.x, vy = c.y - a.y, vz = c.z - a.z;
        let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const m = Math.hypot(nx, ny, nz) || 1;
        nx /= m; ny /= m; nz /= m; if (nz < 0) { nx = -nx; ny = -ny; nz = -nz; }
        let t = nx * -0.5 + ny * -0.55 + nz * 0.67; t = Math.max(0, Math.min(1, (t - 0.25) / 0.75));
        const cy = (a.y + b.y + c.y) / 3 / H, cx = (a.x + b.x + c.x) / 3 / W;
        t = Math.max(0, Math.min(1, t * 0.85 + (1 - cy) * 0.12 + (1 - cx) * 0.06));
        const col = `rgb(${dark.map((d, k) => Math.round(d + (light[k] - d) * t)).join(",")})`;
        g.fillStyle = col; g.strokeStyle = col; g.lineWidth = 0.6;
        g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.lineTo(c.x, c.y); g.closePath(); g.fill(); g.stroke();
      };
      for (let j = 0; j < rows - 1; j++) for (let i = 0; i < cols - 1; i++) {
        const a = P[j][i], b = P[j][i + 1], c = P[j + 1][i], d = P[j + 1][i + 1];
        if ((i + j) % 2) { tri(a, b, d); tri(a, d, c); } else { tri(a, b, c); tri(b, d, c); }
      }
    };
    paint();
    const ro = new ResizeObserver(paint); ro.observe(cv);
    return () => ro.disconnect();
  }, [seed]);
  return <canvas ref={ref} aria-hidden className={`absolute inset-0 h-full w-full ${className}`} />;
}
