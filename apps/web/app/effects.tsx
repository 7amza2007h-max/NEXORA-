'use client';
import { useEffect, useRef } from 'react';

/** Fluid cursor trail, dust, magnetic buttons, card light and scroll-speed colour split. Off for reduced motion. */
export default function Effects() {
  const dustRef = useRef<HTMLCanvasElement>(null);
  const fluidRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    // SVG refraction inside backdrop-filter only renders in Chromium; others keep the frosted glass.
    if ((navigator as any).userAgentData?.brands?.some((b: any) => /Chromium/.test(b.brand))) document.documentElement.classList.add('liquid');
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const dust = dustRef.current!, fluid = fluidRef.current!;
    const d = dust.getContext('2d'), f = fluid.getContext('2d');
    if (!d || !f) return;
    let width = 0, height = 0, frame = 0, last = 0, lastY = window.scrollY, split = 0, idle = 99;
    const mouse = { x: -100, y: -100 };
    const chain = Array.from({ length: 18 }, () => ({ x: -100, y: -100 }));
    const dots = Array.from({ length: window.innerWidth < 700 ? 20 : 55 }, () => ({
      x: Math.random(), y: Math.random(), r: Math.random() * 1.4 + .3, s: Math.random() * .014 + .004, pink: Math.random() > .7
    }));
    const resize = () => { width = dust.width = fluid.width = window.innerWidth; height = dust.height = fluid.height = window.innerHeight; };
    const draw = (now: number) => {
      frame = requestAnimationFrame(draw);
      const dt = Math.min(now - last, 100) / 1000; last = now;
      d.clearRect(0, 0, width, height);
      for (const p of dots) {
        p.y -= p.s * dt; if (p.y < 0) { p.y = 1; p.x = Math.random(); }
        d.fillStyle = p.pink ? '#ff3d9a66' : '#27d3ff77';
        d.beginPath(); d.arc(p.x * width, p.y * height, p.r, 0, Math.PI * 2); d.fill();
      }
      const speed = window.scrollY - lastY; lastY = window.scrollY;
      split += (Math.max(-6, Math.min(6, speed * .12)) - split) * .2;
      document.documentElement.style.setProperty('--split', `${split.toFixed(2)}px`);
      f.clearRect(0, 0, width, height);
      if (++idle > 90) return;
      let x = mouse.x, y = mouse.y;
      chain.forEach((point, i) => {
        point.x += (x - point.x) * .42; point.y += (y - point.y) * .42; x = point.x; y = point.y;
        f.fillStyle = `hsl(${190 + i * 8} 100% 62% / ${Math.max(0, 1 - idle / 90)})`;
        f.beginPath(); f.arc(point.x, point.y, 13 * (1 - i / chain.length) + 2, 0, Math.PI * 2); f.fill();
      });
    };
    resize(); frame = requestAnimationFrame(draw);
    window.addEventListener('resize', resize);

    const fine = window.matchMedia('(pointer: fine)').matches;
    let magnet: HTMLElement | null = null;
    const release = () => { if (magnet) { magnet.style.translate = ''; magnet = null; } };
    const move = (e: PointerEvent) => {
      if (mouse.x < 0) chain.forEach(p => { p.x = e.clientX; p.y = e.clientY; });
      mouse.x = e.clientX; mouse.y = e.clientY; idle = 0;
      const target = e.target as Element;
      const button = target.closest?.<HTMLElement>('.primary') ?? null;
      if (button !== magnet) release();
      if (button) {
        const b = button.getBoundingClientRect();
        magnet = button;
        button.style.translate = `${(e.clientX - b.left - b.width / 2) * .16}px ${(e.clientY - b.top - b.height / 2) * .24}px`;
      }
      const card = target.closest?.<HTMLElement>('.data-card,.game-tile,.live-tile,.glass');
      if (card) {
        const b = card.getBoundingClientRect();
        card.style.setProperty('--mx', `${e.clientX - b.left}px`);
        card.style.setProperty('--my', `${e.clientY - b.top}px`);
        card.style.setProperty('--rx', `${((e.clientY - b.top) / b.height - .5) * -9}deg`);
        card.style.setProperty('--ry', `${((e.clientX - b.left) / b.width - .5) * 9}deg`);
      }
    };
    if (fine) window.addEventListener('pointermove', move, { passive: true });
    return () => {
      cancelAnimationFrame(frame); release();
      window.removeEventListener('resize', resize); window.removeEventListener('pointermove', move);
    };
  }, []);

  return <>
    <svg width="0" height="0" style={{ position: 'absolute' }} aria-hidden="true">
      <filter id="liquid" x="-10%" y="-10%" width="120%" height="120%">
        <feTurbulence type="fractalNoise" baseFrequency=".008 .012" numOctaves="2" seed="7" />
        <feDisplacementMap in="SourceGraphic" scale="38" xChannelSelector="R" yChannelSelector="G" />
      </filter>
    </svg>
    <div className="backdrop" aria-hidden="true"><div className="aurora" /><canvas ref={dustRef} /></div>
    <canvas className="fluid" ref={fluidRef} aria-hidden="true" />
  </>;
}
