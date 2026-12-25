'use client';
import Script from 'next/script';
import { useRef } from 'react';

const CLIENT_ID = (process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID ?? '').trim();

export default function GoogleButton({ onCredential }: { onCredential: (credential: string) => void }) {
  const target = useRef<HTMLDivElement>(null);
  if (!CLIENT_ID) return <small className="account-note">Google sign-in will appear after NEXT_PUBLIC_GOOGLE_CLIENT_ID is configured.</small>;
  function render() {
    const google = (window as any).google;
    if (!google?.accounts?.id || !target.current) return;
    target.current.innerHTML = '';
    google.accounts.id.initialize({ client_id: CLIENT_ID, callback: (r: any) => onCredential(r.credential) });
    google.accounts.id.renderButton(target.current, { theme: 'filled_black', size: 'large', shape: 'pill', text: 'continue_with', width: 280 });
  }
  return <>
    {/* onReady also fires when the script is already loaded from an earlier visit */}
    <Script src="https://accounts.google.com/gsi/client" strategy="afterInteractive" onReady={render} />
    <div ref={target} data-no-translate style={{ display: 'flex', justifyContent: 'center', minHeight: 42 }} />
  </>;
}
