import { useEffect, useState } from 'react';
import type { LoadingScreenProps } from './types';
import { ProgressBar } from '../components/ProgressBar';
import { BrandMark } from '../lobby/BrandMark';
import './game.css';

const DEFAULT_TIPS = [
  'Tiny worlds, honest physics.',
  'Every flagship course is seeded daily.',
  'Hold the line — precision beats speed.',
  'Your best score is saved on this device.',
];

/**
 * Full-cover loading state for the game canvas: brand/poster, a live
 * progress bar and rotating tips. GameHost keeps it on screen for at least
 * ~400 ms so a fast cache hit does not flash.
 */
export function LoadingScreen({
  progress,
  title = 'Polyforge Arcade',
  posterUrl,
  tips = DEFAULT_TIPS,
  tipIntervalMs = 2800,
}: LoadingScreenProps) {
  const [tipIndex, setTipIndex] = useState(0);

  useEffect(() => {
    if (tips.length <= 1) return undefined;
    const timer = window.setInterval(() => {
      setTipIndex((index) => (index + 1) % tips.length);
    }, tipIntervalMs);
    return () => window.clearInterval(timer);
  }, [tips, tipIntervalMs]);

  const tip = tips[tipIndex] ?? tips[0];

  return (
    <div className="pf-loading">
      {posterUrl ? (
        <div className="pf-loading__poster">
          <img src={posterUrl} alt="" />
        </div>
      ) : (
        <BrandMark className="pf-loading__mark" />
      )}
      <p className="pf-loading__title">{title}</p>
      <div className="pf-loading__progress">
        <ProgressBar value={progress.fraction} size="md" showPercent />
        {progress.label && <p className="pf-loading__label">{progress.label}</p>}
      </div>
      {tip && (
        <p className="pf-loading__tip" key={tipIndex}>
          {tip}
        </p>
      )}
    </div>
  );
}
