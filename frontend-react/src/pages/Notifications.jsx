// src/pages/Notifications.jsx
import { api, timeAgo } from '../api';

/** Map notification message keywords → icon + accent color */
function notifMeta(msg = '') {
  const m = msg.toLowerCase();
  if (m.includes('reply') || m.includes('sent'))          return { icon: '📤', color: '#A78BFA' };
  if (m.includes('email') || m.includes('inbox'))         return { icon: '📬', color: '#60A5FA' };
  if (m.includes('plan') || m.includes('subscri'))        return { icon: '💳', color: '#34D399' };
  if (m.includes('trial'))                                 return { icon: '⏳', color: '#FCD34D' };
  if (m.includes('upload') || m.includes('knowledge'))    return { icon: '📚', color: '#F472B6' };
  if (m.includes('error') || m.includes('fail'))          return { icon: '⚠️', color: '#FCA5A5' };
  if (m.includes('connect') || m.includes('oauth'))       return { icon: '🔗', color: '#818CF8' };
  return { icon: '🔔', color: '#A78BFA' };
}

export default function Notifications({ notifications, onRefresh }) {
  const unreadCount = notifications.filter(n => !n.is_read).length;

  async function markAll() {
    await api('/notifications/read-all', { method: 'PATCH' });
    onRefresh();
  }

  async function markOne(id) {
    await api(`/notifications/${id}/read`, { method: 'PATCH' }).catch(() => {});
    onRefresh();
  }

  return (
    <div className="page-content">
      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem', flexWrap: 'wrap', gap: '.75rem' }}>
        <div>
          <h2 className="page-title" style={{ margin: 0 }}>
            Notifications
            {unreadCount > 0 && (
              <span style={{ marginLeft: '.6rem', fontSize: '.7rem', background: 'var(--p)', color: '#fff', borderRadius: 20, padding: '.15rem .5rem', fontWeight: 700, verticalAlign: 'middle' }}>
                {unreadCount} new
              </span>
            )}
          </h2>
          <p style={{ color: 'var(--sub)', fontSize: '.85rem', marginTop: '.25rem' }}>
            System alerts, AI activity, and account updates
          </p>
        </div>
        {unreadCount > 0 && (
          <button className="btn btn-outline" onClick={markAll} style={{ fontSize: '.82rem' }}>
            ✓ Mark all as read
          </button>
        )}
      </div>

      {/* List */}
      <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
        {notifications.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '3.5rem 2rem', color: 'var(--sub)' }}>
            <div style={{ fontSize: '2.8rem', marginBottom: '.75rem' }}>🔕</div>
            <strong style={{ color: 'var(--text)', display: 'block', marginBottom: '.35rem' }}>No notifications yet</strong>
            <p style={{ fontSize: '.85rem' }}>You'll see AI activity, email events, and billing alerts here.</p>
          </div>
        ) : notifications.map((n, i) => {
          const { icon, color } = notifMeta(n.message);
          return (
            <div
              key={n.id}
              onClick={() => !n.is_read && markOne(n.id)}
              style={{
                display: 'flex', gap: '1rem', alignItems: 'flex-start',
                padding: '1rem 1.4rem',
                borderBottom: i < notifications.length - 1 ? '1px solid var(--border)' : 'none',
                background: n.is_read ? 'transparent' : 'rgba(124,58,237,.06)',
                cursor: n.is_read ? 'default' : 'pointer',
                transition: 'background .15s',
              }}
              onMouseEnter={e => { if (!n.is_read) e.currentTarget.style.background = 'rgba(124,58,237,.1)'; }}
              onMouseLeave={e => { if (!n.is_read) e.currentTarget.style.background = 'rgba(124,58,237,.06)'; }}
            >
              {/* Icon */}
              <div style={{
                width: 38, height: 38, borderRadius: '50%', flexShrink: 0,
                background: color + '18',
                border: `1px solid ${color}33`,
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                fontSize: '1.1rem', marginTop: 2,
              }}>
                {icon}
              </div>

              {/* Text */}
              <div style={{ flex: 1, minWidth: 0 }}>
                <p style={{
                  fontSize: '.88rem', margin: 0, marginBottom: '.25rem',
                  color: n.is_read ? 'var(--sub)' : 'var(--text)',
                  fontWeight: n.is_read ? 400 : 600,
                  lineHeight: 1.5,
                }}>
                  {n.message}
                </p>
                <small style={{ fontSize: '.74rem', color: 'var(--sub)' }}>
                  🕐 {timeAgo(n.created_at)}
                </small>
              </div>

              {/* Unread dot */}
              {!n.is_read && (
                <div style={{
                  width: 9, height: 9, borderRadius: '50%',
                  background: 'var(--purple)', flexShrink: 0, marginTop: 6,
                  boxShadow: '0 0 6px rgba(167,139,250,.5)',
                }} />
              )}
            </div>
          );
        })}
      </div>

      {notifications.length > 0 && (
        <p style={{ textAlign: 'center', fontSize: '.78rem', color: 'var(--sub)', marginTop: '1rem' }}>
          Showing {notifications.length} notification{notifications.length !== 1 ? 's' : ''} · Click an unread item to mark it as read
        </p>
      )}
    </div>
  );
}
