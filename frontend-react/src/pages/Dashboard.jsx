// src/pages/Dashboard.jsx
import { useEffect, useState } from 'react';
import { Line, Doughnut } from 'react-chartjs-2';
import {
  Chart as ChartJS, CategoryScale, LinearScale, PointElement,
  LineElement, ArcElement, Tooltip, Legend, Filler,
} from 'chart.js';
import { api, timeAgo, catClass, statusClass, statusLabel, confColor } from '../api';

ChartJS.register(CategoryScale, LinearScale, PointElement, LineElement, ArcElement, Tooltip, Legend, Filler);

function EmailDrawer({ emailId, onClose, onRefresh, showToast }) {
  const [email, setEmail] = useState(null);
  const [reply, setReply] = useState('');
  const [sending, setSending] = useState(false);

  useEffect(() => {
    api('/emails/' + emailId).then(d => {
      setEmail(d);
      const last = d.replies?.[d.replies.length - 1];
      setReply(last?.reply_body || '');
    });
  }, [emailId]);

  async function send() {
    setSending(true);
    try {
      await api('/emails/' + emailId + '/reply', { method: 'PATCH', body: JSON.stringify({ reply_body: reply }) });
      const r = await api('/emails/' + emailId + '/send', { method: 'POST' });
      showToast(r.message || 'Sent!', 'success');
      onClose(); onRefresh();
    } catch (e) { showToast('Failed: ' + e.message, 'error'); }
    setSending(false);
  }
  async function escalate() {
    await api('/emails/' + emailId + '/escalate', { method: 'POST' });
    onClose(); onRefresh();
  }
  async function discard() {
    if (!confirm('Delete this email?')) return;
    await api('/emails/' + emailId, { method: 'DELETE' });
    onClose(); onRefresh();
  }

  if (!email) return (
    <div className="drawer-overlay" onClick={onClose}>
      <div className="drawer" onClick={e => e.stopPropagation()}>
        <div style={{ padding: '2rem', color: 'var(--sub)' }}>Loading…</div>
      </div>
    </div>
  );

  return (
    <div className="drawer-overlay" onClick={onClose}>
      <div className="drawer" onClick={e => e.stopPropagation()}>
        <div className="drawer-header">
          <h3 style={{ fontSize: '1.05rem' }}>Email Review</h3>
          <button onClick={onClose} style={{ background: 'none', border: 'none', fontSize: '1.5rem', cursor: 'pointer', color: 'var(--sub)' }}>×</button>
        </div>
        <div className="drawer-body">
          <div className="email-box">
            <div className="email-meta">
              <strong>From:</strong> {email.sender}<br />
              <strong>Subject:</strong> {email.subject}<br />
              <span className="badge badge-gray" style={{ marginTop: '.5rem' }}>{email.category}</span>
              {' '}
              <span className="badge badge-gray">{email.language === 'ar' ? '🇸🇦 Arabic' : email.language === 'fr' ? '🇫🇷 French' : '🇬🇧 English'}</span>
            </div>
            <div className="email-text">{email.body}</div>
          </div>

          <label style={{ fontSize: '.85rem', fontWeight: 600 }}>
            AI Confidence: <span style={{ color: confColor(email.confidence) }}>{email.confidence}%</span>
          </label>
          <div style={{ margin: '.5rem 0 1.2rem' }}>
            <div className="conf-bar">
              <div style={{ width: email.confidence + '%', background: confColor(email.confidence) }} />
            </div>
          </div>

          <label style={{ fontSize: '.85rem', fontWeight: 600 }}>Generated Reply (Edit before sending)</label>
          <textarea
            className="form-control"
            rows={9}
            style={{ marginTop: '.5rem', resize: 'vertical' }}
            value={reply}
            onChange={e => setReply(e.target.value)}
          />
        </div>
        <div className="drawer-footer">
          <button className="btn btn-danger" onClick={discard}>Delete</button>
          <button className="btn btn-outline" onClick={escalate}>Escalate to Human</button>
          <button className="btn btn-primary" style={{ marginLeft: 'auto' }} onClick={send} disabled={sending}>
            {sending ? '⏳ Sending…' : 'Send Reply'}
          </button>
        </div>
      </div>
    </div>
  );
}

/* ── Helper: status icon ─────────────────────────────────────────────────── */
function activityIcon(status) {
  return {
    auto_replied: { icon: '🤖', color: '#10B981', bg: 'rgba(16,185,129,.12)' },
    sent:         { icon: '✉️', color: '#6366F1', bg: 'rgba(99,102,241,.12)' },
    pending_review:{ icon: '⏳', color: '#F59E0B', bg: 'rgba(245,158,11,.12)' },
    escalated:    { icon: '⚠️', color: '#EF4444', bg: 'rgba(239,68,68,.12)'  },
    failed:       { icon: '❌', color: '#EF4444', bg: 'rgba(239,68,68,.12)'  },
    ignored:      { icon: '🔇', color: '#94A3B8', bg: 'rgba(148,163,184,.1)' },
  }[status] || { icon: '📧', color: '#94A3B8', bg: 'rgba(148,163,184,.1)' };
}

export default function Dashboard({ showToast }) {
  const [stats, setStats] = useState(null);
  const [trial, setTrial] = useState(null);
  const [drawerEmailId, setDrawerEmailId] = useState(null);
  const [now, setNow] = useState(new Date());

  async function load() {
    const d = await api('/dashboard/stats');
    setStats(d);
    if (d.plan?.trial_days_left !== null) setTrial(d.plan.trial_days_left);
  }
  useEffect(() => { load(); }, []);

  // Live clock for "last seen X seconds ago" updates
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 30000);
    return () => clearInterval(t);
  }, []);

  if (!stats) return (
    <div style={{ padding: '3rem 2rem', display: 'flex', alignItems: 'center', gap: '1rem', color: 'var(--sub)' }}>
      <div style={{ width: 20, height: 20, border: '2px solid var(--p)', borderTopColor: 'transparent', borderRadius: '50%', animation: 'spin 1s linear infinite' }} />
      Loading dashboard…
    </div>
  );

  const s = stats.summary;

  // Last activity: find the most recent email
  const lastEmail = stats.recent_emails?.[0];
  const lastActivityTime = lastEmail?.received_at
    ? new Date(lastEmail.received_at.endsWith('Z') ? lastEmail.received_at : lastEmail.received_at + 'Z')
    : null;
  const minutesSinceLast = lastActivityTime
    ? Math.floor((now - lastActivityTime) / 60000)
    : null;

  const dailyData = {
    labels: stats.daily_emails.map(d => d.day.slice(5)),
    datasets: [{
      label: 'Emails',
      data: stats.daily_emails.map(d => d.count),
      borderColor: '#4F46E5',
      backgroundColor: 'rgba(79,70,229,.1)',
      fill: true,
      tension: .4,
      pointBackgroundColor: '#4F46E5',
      pointRadius: 4,
    }],
  };
  const catData = {
    labels: stats.categories.map(d => d.category),
    datasets: [{
      data: stats.categories.map(d => d.count),
      backgroundColor: ['#4F46E5','#EF4444','#F59E0B','#10B981','#94A3B8'],
      borderWidth: 0,
    }],
  };

  const statCards = [
    { val: `${s.total_emails_month}/${s.emails_limit}`, label: 'Emails This Month', icon: '📨', color: 'var(--p)', sub: `${Math.round((s.total_emails_month/s.emails_limit)*100) || 0}% of limit used` },
    { val: `${s.auto_replied}`, label: 'Auto-Replied', icon: '🤖', color: 'var(--green)', sub: `${s.auto_reply_rate}% auto-reply rate` },
    { val: `${s.pending_review}`, label: 'Awaiting Review', icon: '⏳', color: 'var(--orange)', sub: 'Need your attention' },
    { val: `${s.escalated}`, label: 'Escalated', icon: '⚠️', color: 'var(--red)', sub: 'Require human response' },
  ];

  return (
    <div className="page-content">

      {/* ── Trial Banner ── */}
      {trial !== null && (
        <div style={{
          background: 'linear-gradient(135deg, rgba(245,158,11,.15), rgba(239,68,68,.1))',
          border: '1px solid rgba(245,158,11,.35)',
          color: '#FCD34D',
          padding: '.85rem 1.4rem',
          borderRadius: 12,
          marginBottom: '1.4rem',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '.5rem',
        }}>
          <span style={{ fontWeight: 700, fontSize: '.9rem' }}>
            ⏰ <strong>{trial} days</strong> left in your free trial
          </span>
          <a href="#billing" style={{ background: 'rgba(245,158,11,.25)', border: '1px solid rgba(245,158,11,.4)', borderRadius: 8, padding: '.35rem .9rem', fontSize: '.82rem', fontWeight: 700, color: '#FCD34D', textDecoration: 'none' }}>
            Upgrade Now →
          </a>
        </div>
      )}

      {/* ── Page Header ── */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '1.5rem', flexWrap: 'wrap', gap: '1rem' }}>
        <div>
          <h2 className="page-title" style={{ margin: 0, marginBottom: '.3rem' }}>Dashboard</h2>
          <p style={{ color: 'var(--sub)', fontSize: '.85rem', margin: 0 }}>
            AI performance overview • updated in real-time
          </p>
        </div>

        {/* Last Activity indicator */}
        <div style={{
          display: 'flex',
          alignItems: 'center',
          gap: '.6rem',
          background: 'var(--card)',
          border: '1px solid var(--border)',
          borderRadius: 12,
          padding: '.6rem 1rem',
        }}>
          <div style={{
            width: 8, height: 8, borderRadius: '50%',
            background: minutesSinceLast !== null && minutesSinceLast < 60 ? '#10B981' : '#94A3B8',
            boxShadow: minutesSinceLast !== null && minutesSinceLast < 60 ? '0 0 8px #10B981' : 'none',
            flexShrink: 0,
          }} />
          <div>
            <div style={{ fontSize: '.72rem', color: 'var(--sub)', textTransform: 'uppercase', letterSpacing: '.04em', fontWeight: 700 }}>
              Last Activity
            </div>
            <div style={{ fontSize: '.85rem', fontWeight: 600, color: 'var(--text)' }}>
              {lastActivityTime
                ? minutesSinceLast === 0
                  ? 'Just now'
                  : minutesSinceLast < 60
                    ? `${minutesSinceLast}m ago`
                    : timeAgo(lastEmail.received_at)
                : 'No activity yet'}
            </div>
          </div>
        </div>
      </div>

      {/* ── Stat Cards ── */}
      <div className="grid-4" style={{ marginBottom: '1.5rem' }}>
        {statCards.map((c, i) => (
          <div key={i} className="card stat-card" style={{ position: 'relative', overflow: 'hidden' }}>
            <div style={{
              position: 'absolute', top: '-.5rem', right: '-.5rem',
              fontSize: '2.5rem', opacity: .06, lineHeight: 1,
            }}>{c.icon}</div>
            <div style={{ fontSize: '.8rem', color: 'var(--sub)', fontWeight: 600, marginBottom: '.4rem', display: 'flex', alignItems: 'center', gap: '.4rem' }}>
              <span>{c.icon}</span> {c.label}
            </div>
            <div className="stat-val" style={{ color: c.color, fontSize: '1.8rem' }}>{c.val}</div>
            <div style={{ fontSize: '.73rem', color: 'var(--sub)', marginTop: '.3rem' }}>{c.sub}</div>
          </div>
        ))}
      </div>

      {/* ── Charts Row ── */}
      <div className="grid-2" style={{ marginBottom: '1.5rem' }}>
        <div className="card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
            <h3 style={{ margin: 0, fontSize: '1rem', fontWeight: 700 }}>📈 Email Volume</h3>
            <span style={{ fontSize: '.75rem', color: 'var(--sub)' }}>Last 30 days</span>
          </div>
          <Line data={dailyData} options={{
            responsive: true,
            plugins: { legend: { display: false }, tooltip: { mode: 'index', intersect: false } },
            scales: {
              y: { beginAtZero: true, grid: { color: 'rgba(255,255,255,.05)' }, ticks: { color: '#64748B' } },
              x: { grid: { display: false }, ticks: { color: '#64748B', maxRotation: 0 } },
            },
          }} />
        </div>
        <div className="card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
            <h3 style={{ margin: 0, fontSize: '1rem', fontWeight: 700 }}>🗂️ Categories</h3>
            <span style={{ fontSize: '.75rem', color: 'var(--sub)' }}>All time</span>
          </div>
          {stats.categories.length > 0 ? (
            <Doughnut data={catData} options={{
              responsive: true,
              cutout: '65%',
              plugins: { legend: { position: 'bottom', labels: { color: '#64748B', padding: 12 } } },
            }} />
          ) : (
            <div style={{ textAlign: 'center', padding: '3rem', color: 'var(--sub)', fontSize: '.85rem' }}>
              No emails categorized yet
            </div>
          )}
        </div>
      </div>

      {/* ── Recent Activity Timeline ── */}
      <div className="card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.2rem' }}>
          <h3 style={{ margin: 0, fontSize: '1rem', fontWeight: 700 }}>🕐 Recent Activity</h3>
          <span style={{ fontSize: '.75rem', color: 'var(--sub)' }}>{stats.recent_emails?.length || 0} latest emails</span>
        </div>

        {!stats.recent_emails?.length ? (
          <div style={{ textAlign: 'center', padding: '3rem', color: 'var(--sub)' }}>
            <div style={{ fontSize: '2rem', marginBottom: '.5rem' }}>📭</div>
            No emails yet. Connect your inbox in Settings to get started.
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '.6rem' }}>
            {stats.recent_emails.map((e, idx) => {
              const act = activityIcon(e.status);
              const isFirst = idx === 0;
              return (
                <div
                  key={e.id}
                  onClick={() => setDrawerEmailId(e.id)}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '1rem',
                    padding: '.85rem 1rem',
                    borderRadius: 12,
                    background: isFirst ? 'rgba(79,70,229,.06)' : 'transparent',
                    border: `1px solid ${isFirst ? 'rgba(79,70,229,.15)' : 'var(--border)'}`,
                    cursor: 'pointer',
                    transition: 'all .15s',
                  }}
                  onMouseEnter={e2 => e2.currentTarget.style.background = 'rgba(79,70,229,.08)'}
                  onMouseLeave={e2 => e2.currentTarget.style.background = isFirst ? 'rgba(79,70,229,.06)' : 'transparent'}
                >
                  {/* Status icon */}
                  <div style={{
                    width: 40, height: 40, minWidth: 40,
                    borderRadius: 10,
                    background: act.bg,
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    fontSize: '1.1rem',
                  }}>
                    {act.icon}
                  </div>

                  {/* Sender + subject */}
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '.5rem', marginBottom: '.2rem' }}>
                      <span style={{ fontWeight: 700, fontSize: '.9rem', color: 'var(--text)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: 200 }}>
                        {e.sender}
                      </span>
                      {isFirst && <span style={{ fontSize: '.65rem', background: 'rgba(79,70,229,.2)', color: '#818CF8', padding: '1px 6px', borderRadius: 20, fontWeight: 700, flexShrink: 0 }}>Latest</span>}
                    </div>
                    <div style={{ fontSize: '.82rem', color: 'var(--sub)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {e.subject || '(no subject)'}
                    </div>
                  </div>

                  {/* Badge + confidence */}
                  <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: '.3rem', flexShrink: 0 }}>
                    <span className={`badge badge-${statusClass(e.status)}`} style={{ fontSize: '.72rem' }}>
                      {statusLabel(e.status)}
                    </span>
                    <span style={{ fontSize: '.72rem', color: 'var(--sub)' }}>{timeAgo(e.received_at)}</span>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* View All link */}
        {stats.recent_emails?.length > 0 && (
          <div style={{ textAlign: 'center', marginTop: '1rem', paddingTop: '1rem', borderTop: '1px solid var(--border)' }}>
            <a href="#inbox" style={{ fontSize: '.84rem', color: 'var(--p)', fontWeight: 600, textDecoration: 'none' }}>
              View all emails in Inbox →
            </a>
          </div>
        )}
      </div>

      {drawerEmailId && (
        <EmailDrawer
          emailId={drawerEmailId}
          onClose={() => setDrawerEmailId(null)}
          onRefresh={load}
          showToast={showToast}
        />
      )}
    </div>
  );
}
