// src/components/Sidebar.jsx — Desktop sidebar + Mobile bottom nav
import { getCompany, logout } from '../api';

const PAGES = [
  { id: 'dashboard',     icon: '📊', label: 'Dashboard' },
  { id: 'inbox',         icon: '📥', label: 'Inbox' },
  { id: 'knowledge',     icon: '📚', label: 'Knowledge' },
  { id: 'settings',      icon: '⚙️',  label: 'Settings' },
  { id: 'billing',       icon: '💳', label: 'Billing' },
  { id: 'notifications', icon: '🔔', label: 'Alerts' },
];

// Mobile bottom nav — 5 nav items + logout
const MOBILE_PAGES = [
  { id: 'dashboard',     icon: '📊', label: 'Home' },
  { id: 'inbox',         icon: '📥', label: 'Inbox' },
  { id: 'knowledge',     icon: '📚', label: 'KB' },
  { id: 'billing',       icon: '💳', label: 'Billing' },
  { id: 'settings',      icon: '⚙️',  label: 'Settings' },
];

export default function Sidebar({ page, onNav }) {
  const company = getCompany();
  const av = company.name ? company.name[0].toUpperCase() : 'A';

  return (
    <>
      {/* ─── Desktop Sidebar ─────────────────────────────────── */}
      <aside className="sidebar">
        <div className="logo">
          <img src="/royaa_logo.png" alt="Royaa" className="logo-icon" style={{ width:32, height:32, borderRadius:8, objectFit:'cover' }} />
          Royaa
        </div>

        <nav className="nav-menu">
          {PAGES.map(p => (
            <div
              key={p.id}
              className={`nav-item ${page === p.id ? 'active' : ''}`}
              onClick={() => onNav(p.id)}
            >
              <span className="icon">{p.icon}</span>
              {p.label}
            </div>
          ))}
        </nav>

        <div className="company-badge">
          <div className="company-av">{av}</div>
          <div className="company-info">
            <strong>{company.name || 'My Company'}</strong>
            <small onClick={logout}>Logout</small>
          </div>
        </div>
      </aside>

      {/* ─── Mobile Bottom Navigation ────────────────────────── */}
      <nav className="mobile-nav">
        {MOBILE_PAGES.map(p => (
          <button
            key={p.id}
            className={`mobile-nav-item ${page === p.id ? 'active' : ''}`}
            onClick={() => onNav(p.id)}
          >
            <span className="mobile-nav-icon">{p.icon}</span>
            <span className="mobile-nav-label">{p.label}</span>
          </button>
        ))}
        {/* Logout button */}
        <button
          className="mobile-nav-item mobile-nav-logout"
          onClick={logout}
          title="Logout"
        >
          <span className="mobile-nav-icon">🚪</span>
          <span className="mobile-nav-label">Logout</span>
        </button>
      </nav>
    </>
  );
}
