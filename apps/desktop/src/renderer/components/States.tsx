import type { ReactNode } from 'react';
import { Button } from './Controls';
import { RefreshCw, WifiOff } from './Icons';

export function EmptyState({ icon, title, body, action }: { icon: ReactNode; title: string; body?: string; action?: ReactNode }) {
  return (
    <div className="empty-state">
      <div className="empty-icon">{icon}</div>
      <h3>{title}</h3>
      {body && <p>{body}</p>}
      {action && <div className="empty-action">{action}</div>}
    </div>
  );
}

export function ErrorState({ message, onRetry, compact }: { message: string; onRetry?: () => void; compact?: boolean }) {
  return (
    <div className={`error-state ${compact ? 'is-compact' : ''}`} role="alert">
      <WifiOff size={compact ? 18 : 22} />
      <span>{message}</span>
      {onRetry && (
        <Button size="sm" variant="secondary" icon={<RefreshCw size={14} />} onClick={onRetry}>
          Try again
        </Button>
      )}
    </div>
  );
}

export function SkeletonCards({ count = 12 }: { count?: number }) {
  return (
    <div className="card-grid" aria-hidden="true">
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="track-card is-skeleton">
          <div className="skeleton skeleton-art" />
          <div className="skeleton skeleton-line" style={{ width: '78%' }} />
          <div className="skeleton skeleton-line is-small" style={{ width: '52%' }} />
        </div>
      ))}
    </div>
  );
}

export function SkeletonRows({ count = 8 }: { count?: number }) {
  return (
    <div className="track-list" aria-hidden="true">
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="track-row is-skeleton">
          <div className="skeleton" style={{ width: 44, height: 44, borderRadius: 8 }} />
          <div style={{ flex: 1, display: 'grid', gap: 8 }}>
            <div className="skeleton skeleton-line" style={{ width: `${40 + ((i * 17) % 35)}%` }} />
            <div className="skeleton skeleton-line is-small" style={{ width: `${22 + ((i * 11) % 20)}%` }} />
          </div>
        </div>
      ))}
    </div>
  );
}

export function SectionHeader({ title, subtitle, action }: { title: string; subtitle?: string; action?: ReactNode }) {
  return (
    <div className="section-header">
      <div>
        <h2>{title}</h2>
        {subtitle && <p>{subtitle}</p>}
      </div>
      {action}
    </div>
  );
}
