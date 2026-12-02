/**
 * Where the YouTube player currently is on screen. YouTube's terms require
 * the player to stay visible (never covered), so popovers, dialogs and
 * toasts move out of its way instead of opening on top of it.
 */
export interface Rect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

let current: Rect | null = null;

export function videoRect(): Rect | null {
  return current;
}

function px(n: number) {
  return `${Math.max(0, Math.round(n))}px`;
}

/** Called by VideoHost whenever the player moves (null when hidden). */
export function setVideoRect(rect: Rect | null, layout: 'slot' | 'mini' | null) {
  current = rect;
  const root = document.documentElement.style;
  if (!rect || !layout) {
    root.removeProperty('--video-avoid-left');
    root.removeProperty('--video-avoid-right');
    root.removeProperty('--video-avoid-bottom');
    return;
  }
  const gap = 16;
  if (layout === 'slot') {
    // In the lyrics view the video sits in the left column.
    root.setProperty('--video-avoid-left', px(rect.right + gap));
    root.removeProperty('--video-avoid-right');
    root.removeProperty('--video-avoid-bottom');
  } else {
    // The mini player floats at the bottom right, over the content.
    root.setProperty('--video-avoid-right', px(window.innerWidth - rect.left + gap));
    root.setProperty('--video-avoid-bottom', px(rect.bottom - rect.top + gap));
    root.removeProperty('--video-avoid-left');
  }
}

/** Moves a box (e.g. a popover) beside the video if it would overlap it. */
export function avoidVideo(box: { left: number; top: number; width: number; height: number }): { left: number; top: number } {
  const v = current;
  if (!v) return box;
  const overlaps = box.left < v.right && box.left + box.width > v.left && box.top < v.bottom && box.top + box.height > v.top;
  if (!overlaps) return box;
  const margin = 8;
  if (v.right + margin + box.width <= window.innerWidth - margin) return { left: v.right + margin, top: box.top };
  if (v.left - margin - box.width >= margin) return { left: v.left - margin - box.width, top: box.top };
  if (v.top - margin - box.height >= margin) return { left: box.left, top: v.top - margin - box.height };
  return box;
}
