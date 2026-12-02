import { formatTime } from '@lyrix/shared';
import { useRef, useState } from 'react';
import { useFrame } from '../lib/hooks';

/**
 * Seek bar updated every frame through refs (no React re-render per frame).
 * Dragging previews the time and seeks on release.
 */
export function Scrubber({
  position,
  duration,
  onSeek,
  tone = 'default',
  showTimes = true,
  disabled,
  testId,
}: {
  position: () => number;
  duration: () => number;
  onSeek: (ms: number) => void;
  tone?: 'default' | 'onMedia';
  showTimes?: boolean;
  disabled?: boolean;
  testId?: string;
}) {
  const track = useRef<HTMLDivElement>(null);
  const fill = useRef<HTMLDivElement>(null);
  const elapsed = useRef<HTMLSpanElement>(null);
  const total = useRef<HTMLSpanElement>(null);
  const [drag, setDrag] = useState<number | null>(null);
  const dragRef = useRef<number | null>(null);

  useFrame(() => {
    const d = duration();
    const p = dragRef.current ?? position();
    const ratio = d > 0 ? Math.min(1, Math.max(0, p / d)) : 0;
    if (fill.current) fill.current.style.transform = `scaleX(${ratio})`;
    if (track.current) track.current.style.setProperty('--ratio', String(ratio));
    if (elapsed.current) elapsed.current.textContent = formatTime(p);
    if (total.current) total.current.textContent = d > 0 ? formatTime(d) : '--:--';
  });

  const ratioAt = (clientX: number) => {
    const r = track.current!.getBoundingClientRect();
    return Math.min(1, Math.max(0, (clientX - r.left) / r.width));
  };

  return (
    <div className={`scrubber ${tone === 'onMedia' ? 'on-media' : ''} ${drag !== null ? 'is-dragging' : ''} ${disabled ? 'is-disabled' : ''}`} data-testid={testId}>
      {showTimes && <span ref={elapsed} className="scrub-time">0:00</span>}
      <div
        ref={track}
        className="scrub-track"
        role="slider"
        tabIndex={disabled ? -1 : 0}
        aria-label="Seek"
        aria-valuemin={0}
        aria-valuemax={Math.round(duration() / 1000)}
        aria-valuenow={Math.round(position() / 1000)}
        onPointerDown={(e) => {
          if (disabled || duration() <= 0) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          const v = ratioAt(e.clientX) * duration();
          dragRef.current = v;
          setDrag(v);
        }}
        onPointerMove={(e) => {
          if (dragRef.current === null) return;
          const v = ratioAt(e.clientX) * duration();
          dragRef.current = v;
        }}
        onPointerUp={(e) => {
          if (dragRef.current === null) return;
          const v = ratioAt(e.clientX) * duration();
          dragRef.current = null;
          setDrag(null);
          onSeek(v);
        }}
        onPointerCancel={() => {
          dragRef.current = null;
          setDrag(null);
        }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
            e.preventDefault();
            e.stopPropagation();
            onSeek(position() + (e.key === 'ArrowLeft' ? -5000 : 5000));
          }
        }}
      >
        <div className="scrub-rail">
          <div ref={fill} className="scrub-fill" />
        </div>
        <div className="scrub-thumb" />
      </div>
      {showTimes && <span ref={total} className="scrub-time is-total">--:--</span>}
    </div>
  );
}
