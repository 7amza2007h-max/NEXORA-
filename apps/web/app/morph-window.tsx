'use client';
import { useEffect, useRef, type ReactNode } from 'react';
import { flushSync } from 'react-dom';

/** Runs a state change as a view transition, so `source` visibly becomes the window it opens. */
export function morph(update: () => void, source?: HTMLElement | null) {
  const doc = document as any;
  if (!doc.startViewTransition || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return update();
  if (source) source.style.viewTransitionName = 'morph';
  doc.startViewTransition(() => {
    if (source) source.style.viewTransitionName = '';
    flushSync(update);
  });
}

export default function MorphWindow({ label, onClose, children }: { label: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { const d = ref.current; if (d && !d.open) d.showModal(); }, []);
  const close = () => morph(onClose);
  return <dialog ref={ref} className="morph-window glass" aria-label={label}
    onCancel={e => { e.preventDefault(); close(); }} onClick={e => { if (e.target === ref.current) close(); }}>
    <button className="window-close" onClick={close} aria-label="Close">✕</button>
    <div className="window-body">{children}</div>
  </dialog>;
}
