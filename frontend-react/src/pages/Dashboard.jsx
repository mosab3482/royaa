// src/pages/Dashboard.jsx
import { useEffect, useState, useRef } from 'react';
import { Line, Doughnut } from 'react-chartjs-2';
import {
  Chart as ChartJS, CategoryScale, LinearScale, PointElement,
  LineElement, ArcElement, Tooltip, Legend, Filler,
} from 'chart.js';
import { api, timeAgo, catClass, statusClass, confColor } from '../api';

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

export default function Dashboard({ showToast }) {
  const [stats, setStats] = useState(null);
  const [trial, setTrial] = useState(null);
  const [drawerEmailId, setDrawerEmailId] = useState(null);

  async function load() {
    const d = await api('/dashboard/stats');
    setStats(d);
    if (d.plan?.trial_days_left !== null) setTrial(d.plan.trial_days_left);
  }
  useEffect(() => { load(); }, []);

  if (!stats) return <div style={{ padding: '2rem', color: 'var(--sub)' }}>Loading dashboard…</div>;

  const s = stats.summary;
  const dailyData = {
    labels: stats.daily_emails.map(d => d.day.slice(5)),
    datasets: [{
      label: 'Emails',
      data: stats.daily_emails.map(d => d.count),
      borderColor: '#4F46E5',
      backgroundColor: 'rgba(79,70,229,.1)',
      fill: true,
      tension: .4,
    }],
  };
  const catData = {
    labels: stats.categories.map(d => d.category),
    datasets: [{
      data: stats.categories.map(d => d.count),
      backgroundColor: ['#4F46E5','#EF4444','#F59E0B','#10B981','#94A3B8'],
    }],
  };

  return (
    <div className="page-content">
      {trial !== null && (
        <div style={{ background: 'var(--orange)', color: '#fff', padding: '.8rem 1.4rem', borderRadius: 10, marginBottom: '1.2rem', fontWeight: 600, fontSize: '.9rem' }}>
          ⏰ {trial} days left in your free trial.
        </div>
      )}

      <h2 className="page-title">Dashboard Overview</h2>

      <div className="grid-4">
        <div className="card stat-card">
          <div className="stat-val">{s.total_emails_month}/{s.emails_limit}</div>
          <div className="stat-label">Emails This Month</div>
        </div>
        <div className="card stat-card">
          <div className="stat-val" style={{ color: 'var(--green)' }}>{s.auto_replied} ({s.auto_reply_rate}%)</div>
          <div className="stat-label">Auto-Replied</div>
        </div>
        <div className="card stat-card">
          <div className="stat-val" style={{ color: 'var(--orange)' }}>{s.pending_review}</div>
          <div className="stat-label">Awaiting Review</div>
        </div>
        <div className="card stat-card">
          <div className="stat-val" style={{ color: 'var(--red)' }}>{s.escalated}</div>
          <div className="stat-label">Escalated</div>
        </div>
      </div>

      <div className="grid-2">
        <div className="card">
          <h3 style={{ marginBottom: '1rem', fontSize: '1rem' }}>Email Volume (30 Days)</h3>
          <Line data={dailyData} options={{ responsive: true, plugins: { legend: { display: false } }, scales: { y: { beginAtZero: true } } }} />
        </div>
        <div className="card">
          <h3 style={{ marginBottom: '1rem', fontSize: '1rem' }}>Categories</h3>
          <Doughnut data={catData} options={{ responsive: true, plugins: { legend: { position: 'bottom' } } }} />
        </div>
      </div>

      <div className="card">
        <h3 style={{ marginBottom: '1rem', fontSize: '1rem' }}>Recent Activity</h3>
        <div className="tbl-wrap">
          <table className="tbl">
            <thead>
              <tr><th>Sender</th><th>Subject</th><th>Category</th><th>Status</th><th>Confidence</th><th>Time</th></tr>
            </thead>
            <tbody>
              {stats.recent_emails.map(e => (
                <tr key={e.id} onClick={() => setDrawerEmailId(e.id)}>
                  <td>{e.sender}</td>
                  <td style={{ color: 'var(--sub)', maxWidth: 220, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{e.subject || '(no subject)'}</td>
                  <td><span className={`badge badge-${catClass(e.category)}`}>{e.category}</span></td>
                  <td><span className={`badge badge-${statusClass(e.status)}`}>{e.status}</span></td>
                  <td>
                    <div className="conf-bar"><div style={{ width: e.confidence + '%', background: confColor(e.confidence) }} /></div>
                    {e.confidence}%
                  </td>
                  <td style={{ color: 'var(--sub)' }}>{timeAgo(e.received_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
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
