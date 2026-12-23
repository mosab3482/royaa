// src/components/ui.jsx — shared primitives from the Royaa redesign (Figma Make)

const PATHS = {
  arrow: <><path d="M5 12h14" /><path d="m14 7 5 5-5 5" /></>,
  bell: <><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9" /><path d="M10 21h4" /></>,
  book: <><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" /><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2" /></>,
  check: <path d="m5 12 4 4L19 6" />,
  chevron: <path d="m9 18 6-6-6-6" />,
  clock: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>,
  dashboard: <><rect x="3" y="3" width="7" height="7" rx="1" /><rect x="14" y="3" width="7" height="7" rx="1" /><rect x="3" y="14" width="7" height="7" rx="1" /><rect x="14" y="14" width="7" height="7" rx="1" /></>,
  file: <><path d="M6 2h8l4 4v16H6z" /><path d="M14 2v5h5M9 13h6M9 17h6" /></>,
  inbox: <><path d="M4 5h16v14H4z" /><path d="M4 14h4l2 3h4l2-3h4" /></>,
  logout: <><path d="M10 17l5-5-5-5M15 12H3" /><path d="M15 4h5v16h-5" /></>,
  menu: <path d="M4 7h16M4 12h16M4 17h16" />,
  search: <><circle cx="11" cy="11" r="7" /><path d="m20 20-4-4" /></>,
  send: <><path d="m22 2-7 20-4-9-9-4z" /><path d="M22 2 11 13" /></>,
  settings: <><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1-2.8 2.8-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.6v.2h-4V21a1.7 1.7 0 0 0-1-1.6 1.7 1.7 0 0 0-1.9.3l-.1.1L4.2 17l.1-.1a1.7 1.7 0 0 0 .3-1.9A1.7 1.7 0 0 0 3 14H2.8v-4H3a1.7 1.7 0 0 0 1.6-1 1.7 1.7 0 0 0-.3-1.9L4.2 7 7 4.2l.1.1a1.7 1.7 0 0 0 1.9.3A1.7 1.7 0 0 0 10 3V2.8h4V3a1.7 1.7 0 0 0 1 1.6 1.7 1.7 0 0 0 1.9-.3l.1-.1L19.8 7l-.1.1a1.7 1.7 0 0 0-.3 1.9 1.7 1.7 0 0 0 1.6 1h.2v4H21a1.7 1.7 0 0 0-1.6 1Z" /></>,
  spark: <><path d="m12 3 1.2 3.8L17 8l-3.8 1.2L12 13l-1.2-3.8L7 8l3.8-1.2z" /><path d="m19 14 .7 2.3L22 17l-2.3.7L19 20l-.7-2.3L16 17l2.3-.7zM5 14l.7 2.3L8 17l-2.3.7L5 20l-.7-2.3L2 17l2.3-.7z" /></>,
  upload: <><path d="M12 16V3M7 8l5-5 5 5" /><path d="M4 15v5h16v-5" /></>,
  whatsapp: <><path d="M20 11.5a8 8 0 0 1-11.8 7L4 20l1.4-4A8 8 0 1 1 20 11.5Z" /><path d="M9 8.5c.5 3 2 4.5 5 5" /></>,
  x: <path d="m6 6 12 12M18 6 6 18" />,
  instagram: <><rect x="3" y="3" width="18" height="18" rx="5" /><circle cx="12" cy="12" r="4" /><path d="M17.5 6.5v.01" /></>,
  messenger: <><path d="M12 3C7 3 3 6.7 3 11.3c0 2.6 1.3 4.9 3.3 6.4V21l3-1.7c.9.3 1.8.4 2.7.4 5 0 9-3.7 9-8.4S17 3 12 3Z" /><path d="m7.5 13.5 3-3 2.5 2 3.5-3" /></>,
  copy: <><rect x="8" y="8" width="13" height="13" rx="2" /><path d="M16 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h3" /></>,
  // additions in the same stroke style, for actions the prototype doesn't show
  alert: <><circle cx="12" cy="12" r="9" /><path d="M12 8v5M12 16.5v.01" /></>,
  trash: <><path d="M4 7h16M10 11v6M14 11v6" /><path d="M6 7l1 13h10l1-13M9 7V4h6v3" /></>,
  eye: <><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z" /><circle cx="12" cy="12" r="3" /></>,
  refresh: <><path d="M20 11a8 8 0 0 0-14.9-3M4 4v4h4" /><path d="M4 13a8 8 0 0 0 14.9 3M20 20v-4h-4" /></>,
  lock: <><rect x="5" y="11" width="14" height="10" rx="2" /><path d="M8 11V7a4 4 0 0 1 8 0v4" /></>,
  external: <><path d="M14 4h6v6M20 4l-9 9" /><path d="M18 14v6H4V6h6" /></>,
  card: <><rect x="2.5" y="5" width="19" height="14" rx="2" /><path d="M2.5 10h19M6 15h4" /></>,
  globe: <><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3a13 13 0 0 1 0 18 13 13 0 0 1 0-18Z" /></>,
  building: <><path d="M4 21V4h11v17M15 9h5v12M2 21h20" /><path d="M8 8h3M8 12h3M8 16h3" /></>,
};

export function Icon({ name, size = 20, className, style }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"
      strokeLinecap="round" strokeLinejoin="round" aria-hidden className={className} style={style}>
      {PATHS[name]}
    </svg>
  );
}

export function Logo({ compact = false }) {
  return <div className="logo"><LogoMark />{!compact && <strong>Royaa</strong>}</div>;
}

// Royaa app icon ("Instant send"): paper plane with an AI spark. Source: branding/royaa-icon-small.svg
export function LogoMark() {
  return (
    <svg className="logo-mark" viewBox="0 0 512 512" aria-hidden="true" focusable="false">
      <rect width="512" height="512" rx="114" fill="#d45d41" />
      <path d="M100 252 L410 112 L322 410 Z" fill="#f7f6f2" />
      <path d="M410 112 L322 410 L256 292 Z" fill="#e6dccd" />
      <path d="M140 94 Q140 140 186 140 Q140 140 140 186 Q140 140 94 140 Q140 140 140 94 Z" fill="#e3efb6" />
    </svg>
  );
}

// backend status code → design status class + label
const STATUS = {
  pending_review: ['review', 'Needs Review'],
  auto_replied:   ['auto', 'Auto Replied'],
  sent:           ['sent', 'Sent'],
  escalated:      ['escalated', 'Escalated'],
  failed:         ['failed', 'Failed'],
  pending:        ['pending', 'Pending'],
  ignored:        ['ignored', 'Ignored'],
  completed:      ['sent', 'Completed'],
  active:         ['sent', 'Active'],
  suspended:      ['failed', 'Suspended'],
};

export function Status({ code, children }) {
  const [cls, label] = STATUS[code] || ['pending', code];
  return <span className={`status ${cls}`}><span />{children || label}</span>;
}

export function Field({ label, hint, children }) {
  return (
    <label className="field">
      <span>{label}</span>
      {children}
      {hint && <small className="hint">{hint}</small>}
    </label>
  );
}

export function Alert({ type = 'error', children }) {
  if (!children) return null;
  return <div className={`alert ${type}`}><Icon name={type === 'success' ? 'check' : 'alert'} size={15} />{children}</div>;
}

export function Loader({ label = 'Loading…', full = false }) {
  return <div className={`loader ${full ? 'full' : ''}`}><span className="spinner" />{label}</div>;
}
