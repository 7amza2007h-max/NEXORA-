'use client';
import { useEffect, useRef, useState } from 'react';

/** A liquid-glass "N" that refracts the neon behind it. Drag to turn it; scrolling tumbles it. */
export default function Hero3D() {
  const host = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let dispose = () => {};
    let cancelled = false;
    (async () => {
      const THREE = await import('three'); // loaded only when the home page is shown
      const { RoomEnvironment } = await import('three/examples/jsm/environments/RoomEnvironment.js');
      const el = host.current;
      if (cancelled || !el) return;
      const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
      const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      renderer.setPixelRatio(Math.min(window.devicePixelRatio, window.innerWidth < 700 ? 1.5 : 1.75));
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      // Opaque black + screen blending: black disappears into the page, and the glass refracts
      // real colour. (A transparent canvas makes transmissive materials look milky.)
      renderer.setClearColor(0x000000, 1);
      el.appendChild(renderer.domElement);

      const scene = new THREE.Scene();
      const camera = new THREE.PerspectiveCamera(32, 1, .1, 100);
      camera.position.z = 11;
      const pmrem = new THREE.PMREMGenerator(renderer);
      const environment = pmrem.fromScene(new RoomEnvironment(), .04).texture;
      scene.environment = environment;
      scene.environmentIntensity = .8;
      // Coloured rim lights give the bevels their highlights.
      for (const [color, x, y] of [[0x27d3ff, -5, 3], [0xff3d9a, 5, -2]] as const) {
        const light = new THREE.DirectionalLight(color, 3); light.position.set(x, y, 4); scene.add(light);
      }

      const s = new THREE.Shape();
      ([[-1.55, -1.9], [-.65, -1.9], [-.65, .45], [.6, -1.9], [1.55, -1.9], [1.55, 1.9], [.65, 1.9], [.65, -.45], [-.6, 1.9], [-1.55, 1.9]] as const)
        .forEach(([x, y], i) => i ? s.lineTo(x, y) : s.moveTo(x, y));
      const nGeometry = new THREE.ExtrudeGeometry(s, { depth: .75, bevelEnabled: true, bevelSize: .14, bevelThickness: .18, bevelSegments: 8 });
      nGeometry.center();
      const glass = new THREE.MeshPhysicalMaterial({
        color: 0xdfe6ff, transmission: 1, thickness: 1.6, roughness: .06, ior: 1.5, dispersion: 6,
        iridescence: .9, iridescenceIOR: 1.35, clearcoat: 1, attenuationColor: new THREE.Color(0x9d7bff), attenuationDistance: 4
      });
      const letter = new THREE.Mesh(nGeometry, glass);
      const rig = new THREE.Group();
      rig.add(letter);

      const neon = (color: number) => new THREE.MeshBasicMaterial({ color, toneMapped: false });
      const rings = [[2.7, 0x27d3ff, 1.25, .2], [3.15, 0xff3d9a, 1.9, -.45], [2.35, 0x8b5cff, .35, .9]].map(([r, color, rx, ry]) => {
        const ring = new THREE.Mesh(new THREE.TorusGeometry(r, .028, 12, 180), neon(color));
        ring.rotation.set(rx, ry, 0); rig.add(ring); return ring;
      });
      const orbs = [[-2.5, 1.7, -1.4, .2, 0x8b5cff], [2.6, -1.3, -1.2, .27, 0x27d3ff], [1.5, 2.3, -1.8, .13, 0xff3d9a], [-2, -2, -.8, .1, 0x27d3ff]].map(([x, y, z, r, color]) => {
        const orb = new THREE.Mesh(new THREE.SphereGeometry(r, 32, 32), neon(color));
        orb.position.set(x, y, z); rig.add(orb); return orb;
      });
      scene.add(rig);

      // Soft neon light behind the letter, so there is something to bend.
      const glow = (hex: string, x: number, y: number, r: number) => {
        const c = document.createElement('canvas'); c.width = c.height = 128;
        const g = c.getContext('2d')!, fill = g.createRadialGradient(64, 64, 0, 64, 64, 64);
        fill.addColorStop(0, hex); fill.addColorStop(1, '#000000'); g.fillStyle = fill; g.fillRect(0, 0, 128, 128);
        const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace;
        const material = new THREE.MeshBasicMaterial({ map, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
        material.transparent = false; // opaque pass, so the transmission buffer includes it
        const plane = new THREE.Mesh(new THREE.PlaneGeometry(r, r), material);
        plane.position.set(x, y, -3.5); scene.add(plane);
      };
      glow('#5a2bd6', -1.1, .9, 5.2); glow('#0f7fa8', 1.3, -1.1, 5); glow('#8a1f5c', 1.2, 1.4, 3.6);

      const size = () => {
        const { clientWidth: w, clientHeight: h } = el;
        renderer.setSize(w, h, false); camera.aspect = w / Math.max(h, 1);
        camera.position.z = camera.aspect < 1 ? 11 / Math.max(camera.aspect, .7) : 11;
        camera.updateProjectionMatrix();
      };
      let dragX = 0, dragY = 0, spin = 0, grabbed: { x: number; y: number } | null = null, pointerX = 0, pointerY = 0;
      const down = (e: PointerEvent) => { grabbed = { x: e.clientX, y: e.clientY }; el.setPointerCapture(e.pointerId); };
      const up = () => { grabbed = null; };
      const move = (e: PointerEvent) => {
        pointerX = e.clientX / window.innerWidth - .5; pointerY = e.clientY / window.innerHeight - .5;
        if (!grabbed) return;
        dragY += (e.clientX - grabbed.x) * .008; dragX += (e.clientY - grabbed.y) * .006;
        spin = (e.clientX - grabbed.x) * .008;
        grabbed = { x: e.clientX, y: e.clientY };
        if (still) draw(0);
      };
      const draw = (time: number) => {
        const t = time / 1000, scroll = Math.min(window.scrollY / Math.max(window.innerHeight, 1), 1.4);
        if (!grabbed) { dragY += spin; spin *= .94; dragX *= .97; }
        rig.rotation.y = -.4 + Math.sin(t * .5) * .28 + dragY + scroll * 2.4 + pointerX * .35;
        rig.rotation.x = .08 + Math.sin(t * .37) * .07 + dragX + scroll * .5 + pointerY * .25;
        rig.scale.setScalar(1 - scroll * .22);
        rings.forEach((ring, i) => { ring.rotation.z = t * (.12 + i * .07) * (i % 2 ? -1 : 1); });
        orbs.forEach((orb, i) => { orb.position.y += still ? 0 : Math.sin(t * .8 + i * 2) * .0025; });
        renderer.render(scene, camera);
      };

      const resizer = new ResizeObserver(() => { size(); draw(performance.now()); });
      resizer.observe(el);
      const visibility = new IntersectionObserver(([entry]) => renderer.setAnimationLoop(entry.isIntersecting && !still ? draw : null));
      visibility.observe(el);
      el.addEventListener('pointerdown', down);
      window.addEventListener('pointerup', up);
      window.addEventListener('pointermove', move, { passive: true });
      size(); draw(0);

      dispose = () => {
        renderer.setAnimationLoop(null); resizer.disconnect(); visibility.disconnect();
        el.removeEventListener('pointerdown', down); window.removeEventListener('pointerup', up); window.removeEventListener('pointermove', move);
        scene.traverse((o: any) => { o.geometry?.dispose(); o.material?.map?.dispose(); o.material?.dispose(); });
        environment.dispose(); pmrem.dispose(); renderer.dispose(); renderer.forceContextLoss(); renderer.domElement.remove();
      };
    })().catch(() => setFailed(true)); // no WebGL: show the emblem instead
    return () => { cancelled = true; dispose(); };
  }, []);

  return <div className="hero3d" ref={host} role="img" aria-label="NEXORA glass emblem">
    {failed && <img src="/nexora-emblem.png" alt="" />}
  </div>;
}
