// src/components/Sidebar.jsx — Desktop sidebar + mobile bottom nav (Royaa redesign)
import { getCompany, logout } from '../api';
import { Icon, Logo } from './ui';
import { NAV, initials } from '../lib/shared';


const MOBILE_LABEL = { Dashboard: 'Home', 'Knowledge Base': 'Knowledge' };

export default function Sidebar({ page, onNav, unread = 0 }) {
  const company = getCompany();
  const plan = company.plan ? `${company.plan[0].toUpperCase()}${company.plan.slice(1)} plan` : 'Workspace';

  return (
    <>
      <aside className="sidebar">
        <Logo />
        <nav>
          {NAV.map(([id, icon, label]) => (
            <button key={id} className={page === id ? 'active' : ''} onClick={() => onNav(id)}>
              <Icon name={icon} /><span>{label}</span>
              {id === 'notifications' && unread > 0 && <i />}
            </button>
          ))}
        </nav>
        <div className="sidebar-user">
          <span className="avatar">{initials(company.name || 'Royaa')}</span>
          <p><b>{company.name || 'My company'}</b><small>{plan}</small></p>
          <button onClick={logout} title="Logout" aria-label="Logout"><Icon name="logout" size={18} /></button>
        </div>
      </aside>

      <div className="mobile-nav">
        {NAV.slice(0, 5).map(([id, icon, label]) => (
          <button key={id} className={page === id ? 'active' : ''} onClick={() => onNav(id)}>
            <Icon name={icon} /><small>{MOBILE_LABEL[label] || label}</small>
          </button>
        ))}
      </div>
    </>
  );
}
