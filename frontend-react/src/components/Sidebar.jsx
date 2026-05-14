// src/components/Sidebar.jsx
import { getCompany, logout } from '../api';

const PAGES = [
  { id: 'dashboard',     icon: '📊', label: 'Dashboard' },
  { id: 'inbox',         icon: '📥', label: 'Inbox' },
  { id: 'knowledge',     icon: '📚', label: 'Knowledge Base' },
  { id: 'settings',      icon: '⚙️',  label: 'Settings' },
  { id: 'billing',       icon: '💳', label: 'Billing' },
  { id: 'notifications', icon: '🔔', label: 'Notifications' },
];

export default function Sidebar({ page, onNav }) {
  const company = getCompany();
  const av = company.name ? company.name[0].toUpperCase() : 'A';

  return (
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
  );
}
