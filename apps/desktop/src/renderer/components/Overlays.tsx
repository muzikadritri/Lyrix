import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { useStore } from '@lyrix/shared/react';
import { useDismiss } from '../lib/hooks';
import { avoidVideo } from '../lib/videoRect';
import { dismissToast, toastStore } from '../lib/toast';
import { Button } from './Controls';
import { Check, CircleX, X } from './Icons';

/* --------------------------------- Popover -------------------------------- */

export function Popover({
  anchor,
  open,
  onClose,
  children,
  align = 'end',
  side = 'bottom',
  width = 240,
}: {
  anchor: RefObject<HTMLElement | null>;
  open: boolean;
  onClose: () => void;
  children: ReactNode;
  align?: 'start' | 'end';
  side?: 'bottom' | 'top';
  width?: number;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number; origin: string } | null>(null);
  useDismiss(open, onClose, [ref, anchor]);

  useLayoutEffect(() => {
    if (!open || !anchor.current) return;
    const r = anchor.current.getBoundingClientRect();
    const h = ref.current?.offsetHeight ?? 200;
    let left = align === 'end' ? r.right - width : r.left;
    left = Math.max(8, Math.min(left, window.innerWidth - width - 8));
    let top = side === 'bottom' ? r.bottom + 6 : r.top - h - 6;
    let originY = side === 'bottom' ? 'top' : 'bottom';
    if (side === 'bottom' && top + h > window.innerHeight - 8) {
      top = r.top - h - 6;
      originY = 'bottom';
    }
    if (top < 8) top = 8;
    // Never open on top of the YouTube player: move beside it instead.
    ({ left, top } = avoidVideo({ left, top, width, height: h }));
    setPos({ left, top, origin: `${align === 'end' ? 'right' : 'left'} ${originY}` });
  }, [open, anchor, align, side, width]);

  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div
          ref={ref}
          className="popover"
          role="menu"
          style={{ left: pos?.left ?? -9999, top: pos?.top ?? -9999, width, transformOrigin: pos?.origin }}
          initial={{ opacity: 0, scale: 0.96, y: side === 'bottom' ? -4 : 4 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.98, transition: { duration: 0.1 } }}
          transition={{ type: 'spring', stiffness: 520, damping: 34 }}
        >
          {children}
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
}

export function MenuItem({ icon, children, onSelect, danger, checked, disabled }: { icon?: ReactNode; children: ReactNode; onSelect: () => void; danger?: boolean; checked?: boolean; disabled?: boolean }) {
  return (
    <button role="menuitem" className={`menu-item ${danger ? 'is-danger' : ''}`} onClick={onSelect} disabled={disabled}>
      <span className="menu-icon">{icon}</span>
      <span className="menu-label">{children}</span>
      {checked && <Check size={15} className="menu-check" />}
    </button>
  );
}

export function MenuSeparator() {
  return <div className="menu-sep" role="separator" />;
}

export function MenuLabel({ children }: { children: ReactNode }) {
  return <div className="menu-heading">{children}</div>;
}

/* --------------------------------- Dialog --------------------------------- */

export function Dialog({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  width = 420,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children?: ReactNode;
  footer?: ReactNode;
  width?: number;
}) {
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey, true);
    const prev = document.activeElement as HTMLElement | null;
    requestAnimationFrame(() => panel.current?.querySelector<HTMLElement>('input, button.btn-primary, button')?.focus());
    return () => {
      window.removeEventListener('keydown', onKey, true);
      prev?.focus?.();
    };
  }, [open, onClose]);

  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div className="dialog-backdrop" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
          <motion.div
            ref={panel}
            className="dialog"
            role="dialog"
            aria-modal="true"
            aria-label={title}
            style={{ width }}
            initial={{ opacity: 0, scale: 0.94, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: 6, transition: { duration: 0.12 } }}
            transition={{ type: 'spring', stiffness: 420, damping: 32 }}
          >
            <header className="dialog-header">
              <div>
                <h2>{title}</h2>
                {description && <p>{description}</p>}
              </div>
              <button className="icon-btn icon-btn-sm" aria-label="Close" onClick={onClose}>
                <X size={16} />
              </button>
            </header>
            {children && <div className="dialog-body">{children}</div>}
            {footer && <footer className="dialog-footer">{footer}</footer>}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
}

export function ConfirmDialog({
  open,
  onClose,
  onConfirm,
  title,
  description,
  confirmLabel,
  danger,
}: {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void;
  title: string;
  description: string;
  confirmLabel: string;
  danger?: boolean;
}) {
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={title}
      description={description}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant={danger ? 'danger' : 'primary'}
            onClick={() => {
              onConfirm();
              onClose();
            }}
          >
            {confirmLabel}
          </Button>
        </>
      }
    />
  );
}

/* --------------------------------- Toasts --------------------------------- */

export function Toasts() {
  const toasts = useStore(toastStore);
  return (
    <div className="toasts" aria-live="polite">
      <AnimatePresence initial={false}>
        {toasts.map((t) => (
          <motion.div
            key={t.id}
            layout
            className={`toast toast-${t.tone}`}
            initial={{ opacity: 0, y: 16, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.98, transition: { duration: 0.14 } }}
            transition={{ type: 'spring', stiffness: 460, damping: 34 }}
          >
            {t.tone === 'success' && <Check size={16} className="toast-icon" />}
            {t.tone === 'error' && <CircleX size={16} className="toast-icon" />}
            <span>{t.message}</span>
            {t.action && (
              <button
                className="toast-action"
                onClick={() => {
                  t.action!.run();
                  dismissToast(t.id);
                }}
              >
                {t.action.label}
              </button>
            )}
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}
