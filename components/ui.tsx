import type { ReactNode } from 'react';

/** The small set of presentation pieces every screen shares. */

export function Tile({
  label, value, note, tone,
}: { label: string; value: ReactNode; note?: ReactNode; tone?: 'lead' | 'good' | 'bad' }) {
  return (
    <div className={'tile' + (tone ? ' ' + tone : '')}>
      <span>{label}</span>
      <b>{value}</b>
      {note ? <small>{note}</small> : null}
    </div>
  );
}

export function Pill({ tone, children }: { tone: 'ok' | 'warn' | 'bad' | 'info' | 'mute' | 'acc'; children: ReactNode }) {
  return <span className={'pill ' + tone}>{children}</span>;
}

export function Card({
  title, actions, children, className,
}: { title?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={'card' + (className ? ' ' + className : '')}>
      {title || actions ? (
        <header>
          {title ? <h3>{title}</h3> : null}
          {actions ? <div className="actions">{actions}</div> : null}
        </header>
      ) : null}
      {children}
    </section>
  );
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="empty">
      <b>{title}</b>
      {children}
    </div>
  );
}

export function Bar({ value, max, tone }: { value: number; max: number; tone?: 'hot' | 'over' | 'low' }) {
  const pct = max > 0 ? Math.min(100, Math.round((value / max) * 100)) : 0;
  return (
    <div className={'bar' + (tone ? ' ' + tone : '')} title={`${pct}%`}>
      <i style={{ width: pct + '%' }} />
    </div>
  );
}
