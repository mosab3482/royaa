// src/pages/Inbox.jsx
import { useEffect, useState } from 'react';
import { api, timeAgo, catClass, statusClass, statusLabel, confColor } from '../api';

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
    } catch (e) { showToast('Failed: ' + e.message, 'error'); setSending(false); }
  }
  async function escalate() {
    await api('/emails/' + emailId + '/escalate', { method: 'POST' });
    showToast('Escalated to human.', 'success');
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
          {email.status !== 'ignored' && (
            <>
              <button className="btn btn-outline" onClick={escalate}>Escalate to Human</button>
              <button className="btn btn-primary" style={{ marginLeft: 'auto' }} onClick={send} disabled={sending}>
                {sending ? '⏳ Sending…' : 'Send Reply'}
              </button>
            </>
          )}
          {email.status === 'ignored' && (
            <span style={{ marginLeft:'auto', fontSize:'.8rem', color:'var(--sub)', fontStyle:'italic' }}>
              🤖 Automated sender — no reply needed
            </span>
          )}
        </div>
      </div>
    </div>
  );
}

export default function Inbox({ showToast }) {
  const [emails, setEmails] = useState([]);
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [status, setStatus] = useState('');
  const [search, setSearch] = useState('');
  const [drawerEmailId, setDrawerEmailId] = useState(null);

  async function load(p = page) {
    const params = new URLSearchParams({ page: p, ...(status ? { status } : {}), ...(search ? { search } : {}) });
    const d = await api('/emails?' + params);
    setEmails(d.emails); setPages(d.pages); setTotal(d.total); setPage(p);
  }
  useEffect(() => { load(1); }, [status]);

  return (
    <div className="page-content">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem' }}>
        <h2 className="page-title" style={{ margin: 0 }}>Inbox</h2>
        <div style={{ display: 'flex', gap: '.6rem' }}>
          <input
            className="form-control" style={{ width: 200 }}
            placeholder="Search emails…"
            value={search}
            onChange={e => setSearch(e.target.value)}
            onKeyDown={e => e.key === 'Enter' && load(1)}
          />
          <select className="form-control" style={{ width: 160 }} value={status} onChange={e => setStatus(e.target.value)}>
            <option value="">All Status</option>
            <option value="pending_review">Needs Review</option>
            <option value="auto_replied">Auto Replied</option>
            <option value="escalated">Escalated</option>
            <option value="ignored">Ignored (Auto)</option>
          </select>
        </div>
      </div>

      <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
        <div className="tbl-wrap">
          <table className="tbl">
            <thead>
              <tr><th>Sender</th><th>Subject</th><th>Category</th><th>Lang</th><th>Status</th><th>Conf</th><th>Time</th></tr>
            </thead>
            <tbody>
              {emails.length === 0 ? (
                <tr><td colSpan={7} style={{ textAlign: 'center', padding: '2.5rem', color: 'var(--sub)' }}>No emails found.</td></tr>
              ) : emails.map(e => (
                <tr key={e.id} onClick={() => setDrawerEmailId(e.id)}>
                  <td>{e.sender}</td>
                  <td style={{ color: 'var(--sub)', maxWidth: 200, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{e.subject || '(no subject)'}</td>
                  <td><span className={`badge badge-${catClass(e.category)}`}>{e.category}</span></td>
                  <td>{e.language === 'ar' ? '🇸🇦' : e.language === 'fr' ? '🇫🇷' : '🇬🇧'}</td>
                  <td><span className={`badge badge-${statusClass(e.status)}`}>{statusLabel(e.status)}</span></td>
                  <td>{e.confidence}%</td>
                  <td style={{ color: 'var(--sub)' }}>{timeAgo(e.received_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div style={{ padding: '.9rem 1rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderTop: '1px solid var(--border)' }}>
          <span style={{ fontSize: '.84rem', color: 'var(--sub)' }}>Page {page} of {pages} ({total} emails)</span>
          <div style={{ display: 'flex', gap: '.5rem' }}>
            <button className="btn btn-outline" onClick={() => load(Math.max(1, page - 1))} disabled={page <= 1}>Prev</button>
            <button className="btn btn-outline" onClick={() => load(Math.min(pages, page + 1))} disabled={page >= pages}>Next</button>
          </div>
        </div>
      </div>

      {drawerEmailId && (
        <EmailDrawer
          emailId={drawerEmailId}
          onClose={() => setDrawerEmailId(null)}
          onRefresh={() => load(page)}
          showToast={showToast}
        />
      )}
    </div>
  );
}
