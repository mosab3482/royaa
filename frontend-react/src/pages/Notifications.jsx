// src/pages/Notifications.jsx (Royaa redesign)
import { api, timeAgo } from '../api';
import { Icon } from '../components/ui';

function iconFor(msg = '') {
  const m = msg.toLowerCase();
  if (m.includes('reply') || m.includes('sent')) return 'spark';
  if (m.includes('upload') || m.includes('knowledge') || m.includes('file')) return 'file';
  if (m.includes('trial') || m.includes('expire')) return 'clock';
  if (m.includes('plan') || m.includes('subscri') || m.includes('payment')) return 'card';
  if (m.includes('whatsapp')) return 'whatsapp';
  if (m.includes('error') || m.includes('fail')) return 'alert';
  if (m.includes('email') || m.includes('inbox') || m.includes('message')) return 'inbox';
  return 'bell';
}

export default function Notifications({ notifications = [], onRefresh }) {
  const unread = notifications.filter(n => !n.is_read).length;

  async function markAll() {
    await api('/notifications/read-all', { method: 'PATCH' }).catch(() => {});
    onRefresh();
  }
  async function markOne(id) {
    await api(`/notifications/${id}/read`, { method: 'PATCH' }).catch(() => {});
    onRefresh();
  }

  return (
    <main className="page">
      <div className="page-title">
        <div><h1>Notifications {unread > 0 && <b className="count">{unread}</b>}</h1><p>Stay up to date with your Royaa workspace.</p></div>
        {unread > 0 && <button className="btn soft" onClick={markAll}>Mark all as read</button>}
      </div>
      <section className="notification-list card">
        {notifications.length === 0 ? (
          <div className="muted-empty"><Icon name="bell" size={30} /><b>No notifications yet</b>You’ll see AI activity, email events and billing alerts here.</div>
        ) : notifications.map(n => (
          <button key={n.id} className={!n.is_read ? 'unread' : ''} onClick={() => !n.is_read && markOne(n.id)}>
            <span><Icon name={iconFor(n.message)} /></span>
            <p><b>{n.message}</b><small>{n.is_read ? 'Read' : 'Click to mark as read'}</small></p>
            <time>{timeAgo(n.created_at)}</time>
            {!n.is_read && <i />}
          </button>
        ))}
      </section>
    </main>
  );
}
