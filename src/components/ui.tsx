import React, { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle, Check, ChevronRight, Copy, FileImage, Inbox, Loader2, X,
} from 'lucide-react';
import { useToast } from '../context/ToastContext';
import {
  DESIGN_STATUS, GROUP_STATUS, ITEM_STATUS, ORDER_STATUS, PAYMENT_STATUS, STAGES, stageIndex,
} from '../lib/format';

export function Button({
  variant = 'primary', size = 'md', loading, icon, children, className = '', ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger' | 'soft' | 'dark';
  size?: 'sm' | 'md' | 'lg';
  loading?: boolean;
  icon?: React.ReactNode;
}) {
  return (
    <button className={`btn btn-${variant} btn-${size} ${className}`} disabled={loading || props.disabled} {...props}>
      {loading ? <Loader2 size={16} className="spin" /> : icon}
      {children && <span>{children}</span>}
    </button>
  );
}

export function Badge({ tone = 'gray', children, dot = false }: { tone?: string; children: React.ReactNode; dot?: boolean }) {
  return <span className={`badge badge-${tone}`}>{dot && <i className="badge-dot" />}{children}</span>;
}

export function OrderStatusBadge({ status }: { status: string }) {
  const meta = ORDER_STATUS[status] || { label: status, tone: 'gray' };
  return <Badge tone={meta.tone} dot>{meta.label}</Badge>;
}

export function ItemStatusBadge({ status }: { status: string }) {
  const meta = ITEM_STATUS[status] || { label: status, tone: 'gray' };
  return <Badge tone={meta.tone}>{meta.label}</Badge>;
}

export function DesignStatusBadge({ status }: { status: string }) {
  const meta = DESIGN_STATUS[status] || { label: status, tone: 'gray' };
  return <Badge tone={meta.tone}>{meta.label}</Badge>;
}

export function PaymentBadge({ status }: { status: string }) {
  const meta = PAYMENT_STATUS[status] || { label: status, tone: 'gray' };
  return <Badge tone={meta.tone} dot>{meta.label}</Badge>;
}

export function GroupStatusBadge({ status }: { status: string }) {
  const meta = GROUP_STATUS[status] || { label: status, tone: 'gray' };
  return <Badge tone={meta.tone} dot>{meta.label}</Badge>;
}

export function Modal({
  open, onClose, title, subtitle, children, footer, size = 'md', className = '',
}: {
  open: boolean;
  onClose: () => void;
  title?: React.ReactNode;
  subtitle?: React.ReactNode;
  children: React.ReactNode;
  footer?: React.ReactNode;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
}) {
  const dialogRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const previousFocus = document.activeElement as HTMLElement | null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const focusable = () => Array.from(
      dialogRef.current?.querySelectorAll<HTMLElement>(
        'a[href], button:not([disabled]), textarea, input, select, [tabindex]:not([tabindex="-1"])',
      ) || [],
    ).filter((el) => el.offsetParent !== null || el === document.activeElement);

    const timer = window.setTimeout(() => {
      const items = focusable();
      (items[0] || dialogRef.current)?.focus();
    }, 0);

    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { onClose(); return; }
      if (e.key !== 'Tab') return;
      const items = focusable();
      if (!items.length) return;
      const first = items[0];
      const last = items[items.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    };
    document.addEventListener('keydown', handler);

    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('keydown', handler);
      document.body.style.overflow = previousOverflow;
      previousFocus?.focus?.();
    };
  }, [open, onClose]);

  if (!open) return null;
  return createPortal(
    <div className="modal-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div ref={dialogRef} className={`modal modal-${size} ${className}`} role="dialog" aria-modal="true" tabIndex={-1}>
        {(title || subtitle) && (
          <div className="modal-head">
            <div>
              {title && <h2>{title}</h2>}
              {subtitle && <p>{subtitle}</p>}
            </div>
            <button className="icon-btn" onClick={onClose} aria-label="Tutup"><X size={18} /></button>
          </div>
        )}
        <div className="modal-body">{children}</div>
        {footer && <div className="modal-foot">{footer}</div>}
      </div>
    </div>,
    document.body,
  );
}

export function Skeleton({ lines = 3, className = '' }: { lines?: number; className?: string }) {
  return (
    <div className={`skeleton-stack ${className}`} aria-hidden="true">
      {Array.from({ length: lines }).map((_, index) => (
        <div key={index} className="skeleton-line" style={{ width: `${Math.max(35, 100 - index * 12)}%` }} />
      ))}
    </div>
  );
}

export function ErrorState({
  title = 'Gagal memuat data', message, onRetry, icon,
}: { title?: string; message?: string; onRetry?: () => void; icon?: React.ReactNode }) {
  return (
    <div className="empty state-error" role="alert">
      <div className="empty-icon">{icon || <AlertTriangle size={26} />}</div>
      <strong>{title}</strong>
      {message && <p>{message}</p>}
      {onRetry && <Button variant="secondary" size="sm" onClick={onRetry}>Coba lagi</Button>}
    </div>
  );
}

export function ConfirmDialog({
  open, title, message, confirmLabel = 'Ya, lanjutkan', cancelLabel = 'Batal', tone = 'danger', loading, onConfirm, onClose,
}: {
  open: boolean;
  title: React.ReactNode;
  message?: React.ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: 'danger' | 'primary';
  loading?: boolean;
  onConfirm: () => void;
  onClose: () => void;
}) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      size="sm"
      footer={(
        <>
          <Button variant="secondary" onClick={onClose} disabled={loading}>{cancelLabel}</Button>
          <Button variant={tone === 'danger' ? 'danger' : 'primary'} loading={loading} onClick={onConfirm}>{confirmLabel}</Button>
        </>
      )}
    >
      <p className="muted">{message}</p>
    </Modal>
  );
}

export function Field({
  label, hint, required, children, className = '',
}: { label?: string; hint?: string; required?: boolean; children: React.ReactNode; className?: string }) {
  return (
    <label className={`field ${className}`}>
      {label && <span className="field-label">{label}{required && <b>*</b>}</span>}
      {children}
      {hint && <span className="field-hint">{hint}</span>}
    </label>
  );
}

export function PageHeader({
  title, subtitle, actions, eyebrow,
}: { title: React.ReactNode; subtitle?: React.ReactNode; actions?: React.ReactNode; eyebrow?: React.ReactNode }) {
  return (
    <div className="page-head">
      <div className="page-head-text">
        {eyebrow && <div className="eyebrow">{eyebrow}</div>}
        <h1>{title}</h1>
        {subtitle && <p>{subtitle}</p>}
      </div>
      {actions && <div className="page-actions">{actions}</div>}
    </div>
  );
}

export function StatCard({
  icon, label, value, sub, tone = 'teal', onClick,
}: { icon: React.ReactNode; label: string; value: React.ReactNode; sub?: React.ReactNode; tone?: string; onClick?: () => void }) {
  return (
    <div className={`stat-card stat-${tone} ${onClick ? 'clickable' : ''}`} onClick={onClick}>
      <div className="stat-icon">{icon}</div>
      <div className="stat-body">
        <span className="stat-label">{label}</span>
        <strong className="stat-value">{value}</strong>
        {sub && <span className="stat-sub">{sub}</span>}
      </div>
    </div>
  );
}

export function Empty({ title = 'Belum ada data', message, action, icon }: { title?: string; message?: string; action?: React.ReactNode; icon?: React.ReactNode }) {
  return (
    <div className="empty">
      <div className="empty-icon">{icon || <Inbox size={28} />}</div>
      <h3>{title}</h3>
      {message && <p>{message}</p>}
      {action}
    </div>
  );
}

export function PageLoader({ label = 'Memuat data...' }: { label?: string }) {
  return (
    <div className="page-loader">
      <Loader2 size={26} className="spin" />
      <span>{label}</span>
    </div>
  );
}

export function ProgressBar({ value, tone = 'teal', label }: { value: number; tone?: string; label?: string }) {
  return (
    <div className="progress-wrap">
      <div className="progress"><div className={`progress-fill tone-${tone}`} style={{ width: `${Math.max(2, Math.min(100, value))}%` }} /></div>
      {label && <span className="progress-label">{label}</span>}
    </div>
  );
}

export function Stepper({ status }: { status: string }) {
  const current = status === 'siap_diambil' || status === 'selesai' ? 5 : stageIndex(status);
  const cancelled = status === 'dibatalkan';
  if (cancelled) {
    return <div className="stepper cancelled"><span className="badge badge-red">Order dibatalkan</span></div>;
  }
  return (
    <div className="stepper">
      {STAGES.map((stage, index) => {
        const done = index < current || status === 'selesai';
        const active = index === current;
        return (
          <React.Fragment key={stage.key}>
            <div className={`step ${done ? 'done' : ''} ${active ? 'active' : ''}`}>
              <div className="step-dot">{done ? <Check size={12} /> : index + 1}</div>
              <span>{stage.label}</span>
            </div>
            {index < STAGES.length - 1 && <div className={`step-line ${done ? 'done' : ''}`}><ChevronRight size={13} /></div>}
          </React.Fragment>
        );
      })}
    </div>
  );
}

export function Avatar({ name, size = 36, tone }: { name?: string; size?: number; tone?: string }) {
  const text = (name || '?').split(' ').filter(Boolean).slice(0, 2).map((p) => p[0]?.toUpperCase()).join('');
  const colors = ['teal', 'indigo', 'amber', 'rose', 'blue', 'purple'];
  const picked = tone || colors[(name || '').length % colors.length];
  return <span className={`avatar avatar-${picked}`} style={{ width: size, height: size, fontSize: size * 0.34 }}>{text || '?'}</span>;
}

export function Thumb({ src, alt, size = 56 }: { src?: string | null; alt?: string; size?: number }) {
  if (!src) {
    return <div className="thumb thumb-empty" style={{ width: size, height: size }}><FileImage size={size * 0.36} /></div>;
  }
  const clean = src.split('?')[0].toLowerCase();
  const isImage = /\.(png|jpe?g|webp|gif|svg)$/.test(clean);
  if (!isImage) {
    const ext = clean.split('.').pop()?.toUpperCase() || 'FILE';
    return (
      <a className="thumb thumb-file" href={src} target="_blank" rel="noreferrer" style={{ width: size, height: size }} title={alt}>
        <FileImage size={size * 0.28} />
        <b>{ext}</b>
      </a>
    );
  }
  return <img className="thumb" src={src} alt={alt || 'Preview'} style={{ width: size, height: size }} loading="lazy" />;
}

export function CopyButton({ value, label = 'Copy', size = 'sm' }: { value?: string | null; label?: string; size?: 'sm' | 'md' }) {
  const toast = useToast();
  if (!value) return null;
  return (
    <Button
      variant="ghost"
      size={size as 'sm' | 'md'}
      icon={<Copy size={14} />}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(value);
          toast.success('Tersalin', 'Link berhasil disalin ke clipboard.');
        } catch {
          toast.error('Gagal menyalin', 'Browser memblokir akses clipboard.');
        }
      }}
    >
      {label}
    </Button>
  );
}

export function Tabs({
  tabs, active, onChange,
}: { tabs: Array<{ key: string; label: React.ReactNode; count?: number }>; active: string; onChange: (key: string) => void }) {
  return (
    <div className="tabs">
      {tabs.map((tab) => (
        <button key={tab.key} className={`tab ${active === tab.key ? 'active' : ''}`} onClick={() => onChange(tab.key)}>
          {tab.label}
          {tab.count !== undefined && <span className="tab-count">{tab.count}</span>}
        </button>
      ))}
    </div>
  );
}

export function SearchBox({ value, onChange, placeholder = 'Cari...' }: { value: string; onChange: (v: string) => void; placeholder?: string }) {
  return (
    <div className="search-box">
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
      <input value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} />
      {value && <button onClick={() => onChange('')} aria-label="Hapus pencarian"><X size={14} /></button>}
    </div>
  );
}

export function BarChart({ data, height = 150, format }: { data: Array<{ label: string; value: number }>; height?: number; format?: (v: number) => string }) {
  const max = Math.max(1, ...data.map((d) => d.value));
  return (
    <div className="bar-chart" style={{ height }}>
      {data.map((item) => (
        <div className="bar-item" key={item.label} title={`${item.label}: ${format ? format(item.value) : item.value}`}>
          <div className="bar-value">{item.value > 0 && format ? format(item.value) : ''}</div>
          <div className="bar-track">
            <div className="bar-fill" style={{ height: `${Math.max(3, (item.value / max) * 100)}%` }} />
          </div>
          <span className="bar-label">{item.label}</span>
        </div>
      ))}
    </div>
  );
}

export function DataRow({ label, value, strong }: { label: string; value: React.ReactNode; strong?: boolean }) {
  return <div className={`data-row ${strong ? 'strong' : ''}`}><span>{label}</span><b>{value}</b></div>;
}

export function Section({
  title, subtitle, icon, children, defaultOpen = true, className = '', actions,
}: {
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  icon?: React.ReactNode;
  children: React.ReactNode;
  defaultOpen?: boolean;
  className?: string;
  actions?: React.ReactNode;
}) {
  const [open, setOpen] = React.useState(defaultOpen);
  return (
    <section className={`card section-card ${className}`}>
      <div className="section-head">
        <button
          type="button"
          className="section-toggle"
          onClick={() => setOpen((value) => !value)}
          aria-expanded={open}
        >
          {icon}
          <span>
            <strong>{title}</strong>
            {subtitle && <small className="muted">{subtitle}</small>}
          </span>
          <ChevronRight size={16} className={`section-chevron ${open ? 'open' : ''}`} />
        </button>
        {actions && <div className="row-gap">{actions}</div>}
      </div>
      {open && <div className="section-body">{children}</div>}
    </section>
  );
}
