'use client';

export default function Switch({ on, label, hint, onChange, disabled }:
  { on: boolean; label: string; hint?: string; onChange: (next: boolean) => void; disabled?: boolean }) {
  return <button type="button" role="switch" aria-checked={on} disabled={disabled} className="switch-row" onClick={() => onChange(!on)}>
    <span><b>{label}</b>{hint && <small>{hint}</small>}</span>
    <i className="nx-toggle" aria-hidden="true" />
  </button>;
}
