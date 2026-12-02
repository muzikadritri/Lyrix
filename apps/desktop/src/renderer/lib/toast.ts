import { createStore } from '@lyrix/shared';

export interface Toast {
  id: number;
  message: string;
  tone: 'default' | 'success' | 'error';
  action?: { label: string; run: () => void };
}

export const toastStore = createStore<Toast[]>([]);
let seq = 0;

export function toast(message: string, options: { tone?: Toast['tone']; action?: Toast['action']; durationMs?: number } = {}) {
  const id = ++seq;
  toastStore.setState((list) => [...list.slice(-2), { id, message, tone: options.tone ?? 'default', action: options.action }]);
  setTimeout(() => dismissToast(id), options.durationMs ?? 3200);
}

export function dismissToast(id: number) {
  toastStore.setState((list) => list.filter((t) => t.id !== id));
}
