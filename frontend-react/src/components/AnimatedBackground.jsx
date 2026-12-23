// src/components/AnimatedBackground.jsx — animated backdrop of interconnected, drifting "cells"
// Two layers: a couple of very soft colour-wash blobs (CSS) + a canvas network of
// filled, softly-pulsing circles connected by faint lines when they drift close together.
// `variant="hero"` is the fuller-strength version for the landing page;
// `variant="ambient"` is a faint, low-cost version used behind the logged-in app shell.
import { useEffect, useRef } from 'react';

const PALETTE = [
  [124, 58, 237],  // violet
  [37, 99, 235],   // blue
  [13, 148, 136],  // teal
  [236, 72, 153],  // pink
  [245, 158, 11],  // amber
];

export default function AnimatedBackground({ variant = 'ambient', className = '' }) {
  const canvasRef = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const ctx = canvas.getContext('2d');
    const isHero = variant === 'hero';
    const DENSITY = isHero ? 26000 : 48000; // px² per cell — smaller = denser
    let cells = [];
    let w, h, dpr, raf, t = 0;

    function size() {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = canvas.offsetWidth;
      h = canvas.offsetHeight;
      canvas.width = w * dpr;
      canvas.height = h * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const count = Math.max(14, Math.min(70, Math.floor((w * h) / DENSITY)));
      cells = Array.from({ length: count }, () => ({
        x: Math.random() * w,
        y: Math.random() * h,
        r: Math.random() * (isHero ? 7 : 5) + (isHero ? 4 : 3),
        vx: (Math.random() - 0.5) * 0.1,
        vy: (Math.random() - 0.5) * 0.1,
        c: PALETTE[Math.floor(Math.random() * PALETTE.length)],
        phase: Math.random() * Math.PI * 2,
      }));
    }

    function step() {
      t += 0.012;
      ctx.clearRect(0, 0, w, h);
      const linkDist = isHero ? 155 : 115;

      for (let i = 0; i < cells.length; i++) {
        const p = cells[i];
        p.x += p.vx; p.y += p.vy;
        if (p.x < -20) p.x = w + 20; if (p.x > w + 20) p.x = -20;
        if (p.y < -20) p.y = h + 20; if (p.y > h + 20) p.y = -20;
        for (let j = i + 1; j < cells.length; j++) {
          const q = cells[j];
          const dx = p.x - q.x, dy = p.y - q.y;
          const d = Math.sqrt(dx * dx + dy * dy);
          if (d < linkDist) {
            const [r, g, b] = p.c;
            ctx.strokeStyle = `rgba(${r},${g},${b},${(1 - d / linkDist) * (isHero ? 0.16 : 0.09)})`;
            ctx.lineWidth = 1;
            ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(q.x, q.y); ctx.stroke();
          }
        }
      }

      for (const p of cells) {
        const pulse = 1 + Math.sin(t + p.phase) * 0.12;
        const r = p.r * pulse;
        const [cr, cg, cb] = p.c;
        // soft cell body
        ctx.beginPath();
        ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(${cr},${cg},${cb},${isHero ? 0.11 : 0.07})`;
        ctx.fill();
        // nucleus
        ctx.beginPath();
        ctx.arc(p.x, p.y, Math.max(1.2, r * 0.32), 0, Math.PI * 2);
        ctx.fillStyle = `rgba(${cr},${cg},${cb},${isHero ? 0.55 : 0.35})`;
        ctx.fill();
      }
      raf = requestAnimationFrame(step);
    }

    size();
    const ro = new ResizeObserver(size);
    ro.observe(canvas);

    if (!reduceMotion) {
      raf = requestAnimationFrame(step);
    } else {
      step(); // draw one static frame, no animation loop
    }

    return () => { cancelAnimationFrame(raf); ro.disconnect(); };
  }, [variant]);

  return (
    <div className={`anim-bg anim-bg-${variant} ${className}`} aria-hidden="true">
      <div className="anim-bg-blob blob-1" />
      <div className="anim-bg-blob blob-2" />
      <div className="anim-bg-blob blob-3" />
      <canvas ref={canvasRef} className="anim-bg-canvas" />
    </div>
  );
}
