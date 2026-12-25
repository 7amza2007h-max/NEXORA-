'use client';
import { useEffect, useRef } from 'react';

/** Ambient particles, cursor light and magnetic buttons. Disabled for reduced motion; pointer effects need a mouse. */
export default function Effects() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const glowRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const canvas = canvasRef.current!, ctx = canvas.getContext('2d');
    if (!ctx) return;
    let width = 0, height = 0, frame = 0, last = 0;
    const count = window.innerWidth < 700 ? 24 : 60;
    const dots = Array.from({ length: count }, () => ({
      x: Math.random(), y: Math.random(), r: Math.random() * 1.6 + .4, s: Math.random() * .014 + .004, violet: Math.random() > .5
    }));
    const resize = () => { width = canvas.width = window.innerWidth; height = canvas.height = window.innerHeight; };
    const draw = (now: number) => {
      frame = requestAnimationFrame(draw);
      if (now - last < 33) return; // 30fps is enough for slow drift and spares the battery
      const dt = Math.min(now - last, 100) / 1000; last = now;
      ctx.clearRect(0, 0, width, height);
      for (const d of dots) {
        d.y -= d.s * dt; if (d.y < 0) { d.y = 1; d.x = Math.random(); }
        ctx.fillStyle = d.violet ? '#9d5cff88' : '#27d3ff88';
        ctx.beginPath(); ctx.arc(d.x * width, d.y * height, d.r, 0, Math.PI * 2); ctx.fill();
      }
    };
    resize(); frame = requestAnimationFrame(draw);
    window.addEventListener('resize', resize);

    const fine = window.matchMedia('(pointer: fine)').matches;
    let magnet: HTMLElement | null = null;
    const release = () => { if (magnet) { magnet.style.translate = ''; magnet = null; } };
    const move = (e: PointerEvent) => {
      if (glowRef.current) glowRef.current.style.transform = `translate3d(${e.clientX}px,${e.clientY}px,0)`;
      const target = e.target as Element;
      const button = target.closest?.<HTMLElement>('.primary') ?? null;
      if (button !== magnet) release();
      if (button) {
        const b = button.getBoundingClientRect();
        magnet = button;
        button.style.translate = `${(e.clientX - b.left - b.width / 2) * .12}px ${(e.clientY - b.top - b.height / 2) * .18}px`;
      }
      const card = target.closest?.<HTMLElement>('.data-card,.feature,.hero');
      if (card) {
        const b = card.getBoundingClientRect();
        card.style.setProperty('--mx', `${e.clientX - b.left}px`);
        card.style.setProperty('--my', `${e.clientY - b.top}px`);
        card.style.setProperty('--rx', `${((e.clientY - b.top) / b.height - .5) * -5}deg`);
        card.style.setProperty('--ry', `${((e.clientX - b.left) / b.width - .5) * 5}deg`);
      }
    };
    if (fine) window.addEventListener('pointermove', move, { passive: true });
    return () => {
      cancelAnimationFrame(frame); release();
      window.removeEventListener('resize', resize); window.removeEventListener('pointermove', move);
    };
  }, []);

  return <div className="fx" aria-hidden="true">
    <div className="aurora" /><canvas ref={canvasRef} /><div className="cursor-glow" ref={glowRef} />
  </div>;
}
