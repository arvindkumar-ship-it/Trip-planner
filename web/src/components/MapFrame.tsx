import { useEffect, useState, type ReactNode } from 'react';

/**
 * The framed map with a full-screen switch. In the page the map stays the size the layout
 * gives it; "Full screen" lifts the same map over the whole window to pan, tilt and look
 * around, and Esc or "Close full screen" puts it back. The map is not recreated, so nothing
 * reloads.
 */
export function MapFrame({ children, label, className = '' }: { children: (fullscreen: boolean) => ReactNode; label: string; className?: string }) {
  const [fullscreen, setFullscreen] = useState(false);

  useEffect(() => {
    if (!fullscreen) return;
    const escape = (event: KeyboardEvent) => event.key === 'Escape' && setFullscreen(false);
    document.addEventListener('keydown', escape);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', escape);
      document.body.style.overflow = overflow;
    };
  }, [fullscreen]);

  return (
    <section className={`c-mapframe ${className}${fullscreen ? ' is-fullscreen' : ''}`} aria-label={label}>
      {children(fullscreen)}
      <button type="button" className="c-mapframe__expand" aria-pressed={fullscreen} onClick={() => setFullscreen(!fullscreen)}>
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
          {fullscreen ? <path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5" /> : <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />}
        </svg>
        {fullscreen ? 'Close full screen' : 'Full screen'}
      </button>
    </section>
  );
}
