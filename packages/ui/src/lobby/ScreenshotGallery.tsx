import { useState } from 'react';
import type { ScreenshotGalleryProps } from './types';
import './lobby.css';

/** Main image with a thumbnail strip. Thumbs are real buttons (44 px target). */
export function ScreenshotGallery({ screenshots, alt }: ScreenshotGalleryProps) {
  const [active, setActive] = useState(0);
  const safeIndex = Math.min(active, Math.max(0, screenshots.length - 1));
  const current = screenshots[safeIndex];
  if (!current) return null;

  return (
    <figure className="pf-gallery">
      <div className="pf-gallery__stage">
        <img
          src={current}
          alt={`${alt} screenshot ${safeIndex + 1} of ${screenshots.length}`}
          decoding="async"
        />
      </div>
      {screenshots.length > 1 && (
        <div className="pf-gallery__strip" role="group" aria-label={`${alt} screenshots`}>
          {screenshots.map((url, index) => (
            <button
              key={`${url}-${index}`}
              type="button"
              className={`pf-gallery__thumb${index === safeIndex ? ' pf-gallery__thumb--active' : ''}`}
              aria-label={`Screenshot ${index + 1}`}
              aria-pressed={index === safeIndex}
              onClick={() => setActive(index)}
            >
              <img src={url} alt="" loading="lazy" decoding="async" />
            </button>
          ))}
        </div>
      )}
    </figure>
  );
}
