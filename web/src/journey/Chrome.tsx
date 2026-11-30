import type { ReactNode } from 'react';
import type { PlacePhoto } from '../api';
import { Link } from '../router';
import { useSession } from '../session';

/** The brass eight-point star: the one ornament of the look. */
export function Star({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" className="c-star">
      <path d="M12 1l2.6 6.3L21 4.6l-2.7 6.4L23 12l-4.7 1 2.7 6.4-6.4-2.7L12 23l-2.6-6.3L3 19.4 5.7 13 1 12l4.7-1L3 4.6l6.4 2.7z" fill="none" stroke="currentColor" strokeWidth="1" />
    </svg>
  );
}

/** A short brass rule with a small four-point star: divides, never decorates. */
export function Ornament({ width = 120 }: { width?: number }) {
  return (
    <div className="c-ornament" aria-hidden="true">
      <span style={{ width }} />
      <svg width="11" height="11" viewBox="0 0 24 24">
        <path d="M12 2l3 7 7 3-7 3-3 7-3-7-7-3 7-3z" fill="currentColor" />
      </svg>
      <span style={{ width }} />
    </div>
  );
}

/** Centered wordmark under the star, with quiet links either side. */
export function JourneyHeader({ middle, right }: { middle?: ReactNode; right?: ReactNode }) {
  const { session } = useSession();
  return (
    <header className="c-header">
      <nav className="c-header__nav" aria-label="Main">
        <Link to={session ? '/app/trips' : '/'}>Journeys</Link>
        <Link to="/places">Places</Link>
        <Link to="/pricing">Pricing</Link>
      </nav>
      {middle ?? (
        <Link to="/" className="c-wordmark" aria-label="Raahgir, home">
          <Star />
          <span>Raahgir</span>
        </Link>
      )}
      <div className="c-header__right">
        {right ?? (session ? <Link to="/app">Your trips</Link> : <Link to="/login">Sign in</Link>)}
      </div>
    </header>
  );
}

/** A photo in a white mount with a fine brass ring. Without a photo it shows the name, never a stand-in picture. */
export function Framed({ photo, alt, className = '', ratio }: { photo: PlacePhoto | null | undefined; alt: string; className?: string; ratio?: string }) {
  return (
    <div className={`c-mount ${className}`} style={ratio ? { aspectRatio: ratio } : undefined}>
      {photo ? (
        <img src={photo.url} alt={alt} loading="lazy" decoding="async" />
      ) : (
        <div className={`c-mount__empty${photo === undefined ? ' is-loading' : ''}`}>
          {photo === undefined ? null : (
            <>
              <Star size={22} />
              <span>{alt}</span>
            </>
          )}
        </div>
      )}
    </div>
  );
}

/** Credits for every Commons photo on the page, as CC BY-SA and the Free Art Licence require. */
export function PhotoCredits({ photos }: { photos: Array<PlacePhoto | null | undefined> }) {
  const shown = [...new Map(photos.filter((photo): photo is PlacePhoto => Boolean(photo)).map((photo) => [photo.url, photo])).values()];
  if (shown.length === 0) return null;
  return (
    <details className="c-credits">
      <summary>Photo credits</summary>
      <p>
        Photos from Wikimedia Commons.{' '}
        {shown.map((photo, index) => (
          <span key={photo.url}>
            <a href={photo.page} target="_blank" rel="noreferrer">
              {photo.author}
            </a>{' '}
            ({photo.license}){index < shown.length - 1 ? ', ' : '.'}
          </span>
        ))}
      </p>
    </details>
  );
}

/**
 * A small label for a figure that is not the usual kind. Most figures are planned estimates or
 * typical values, and each section says so once in a footnote; a label on every number would
 * drown the ones that matter. So only "live", "forecast" and "straight line" are marked here.
 */
export function Basis({ kind }: { kind: 'live' | 'forecast' | 'typical' | 'estimated' | 'road' | 'straight' }) {
  if (kind === 'typical' || kind === 'estimated' || kind === 'road') return null;
  const text = { live: 'live', forecast: 'forecast', typical: 'typical', estimated: 'estimate', road: 'by road', straight: 'straight line' }[kind];
  return <span className={`c-basis c-basis--${kind}`}>{text}</span>;
}
