// src/components/Sidebar.jsx — Desktop sidebar + Mobile bottom nav
import { useState } from 'react';
import { getCompany, logout } from '../api';

const PAGES = [
  { id: 'dashboard',     icon: '📊', label: 'Dashboard' },
  { id: 'inbox',         icon: '📥', label: 'Inbox' },
  { id: 'knowledge',     icon: '📚', label: 'Knowledge' },
  { id: 'settings',      icon: '⚙️',  label: 'Settings' },
  { id: 'billing',       icon: '💳', label: 'Billing' },
  { id: 'notifications', icon: '🔔', label: 'Alerts' },
];

// Mobile bottom nav — only show 5 most important pages
const MOBILE_PAGES = [
  { id: 'dashboard',     icon: '📊', label: 'Home' },
  { id: 'inbox',         icon: '📥', label: 'Inbox' },
  { id: 'knowledge',     icon: '📚', label: 'KB' },
  { id: 'settings',      icon: '⚙️',  label: 'Settings' },
  { id: 'notifications', icon: '🔔', label: 'Alerts' },
];

export default function Sidebar({ page, onNav }) {
  const company = getCompany();
  const av = company.name ? company.name[0].toUpperCase() : 'A';
  const [moreOpen, setMoreOpen] = useState(false);

  return (
    <>
      {/* ─── Desktop Sidebar ─────────────────────────────────── */}
      <aside className="sidebar">
        <div className="logo">
          <div className="logo-icon">✦</div>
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
        {/* More button for billing */}
        <button
          className={`mobile-nav-item ${page === 'billing' ? 'active' : ''}`}
          onClick={() => onNav('billing')}
        >
          <span className="mobile-nav-icon">💳</span>
          <span className="mobile-nav-label">Billing</span>
        </button>
      </nav>
    </>
  );
}
