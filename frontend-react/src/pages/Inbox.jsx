// src/pages/Inbox.jsx
import { useEffect, useState } from 'react';
import { api, timeAgo, catClass, statusClass, statusLabel, confColor, getCompany } from '../api';

/* ── WhatsApp message drawer ──────────────────────────────────────────────── */
function WaDrawer({ msgId, onClose, onRefresh, showToast }) {
  const [msg,          setMsg]         = useState(null);
  const [reply,        setReply]       = useState('');
  const [sending,      setSending]     = useState(false);
  const [regenerating, setRegenerating]= useState(false);
  const [replyLang,    setReplyLang]   = useState('ar');
  const company = getCompany();

  useEffect(() => {
    api('/whatsapp/messages/' + msgId).then(d => {
      setMsg(d);
      setReply(d.replies?.[d.replies.length - 1]?.reply_body || '');
      setReplyLang(d.language || 'ar');
    });
  }, [msgId]);

  async function regenerate() {
    setRegenerating(true);
    try {
      const r = await api('/whatsapp/messages/' + msgId + '/regenerate', { method: 'POST', body: JSON.stringify({ language: replyLang }) });
      setReply(r.reply_body || '');
      showToast('Reply regenerated ✅', 'success');
    } catch (e) { showToast('Regenerate failed: ' + e.message, 'error'); }
    setRegenerating(false);
  }

  async function send() {
    setSending(true);
    try {
      await api('/whatsapp/messages/' + msgId + '/reply', { method: 'PATCH', body: JSON.stringify({ reply_body: reply }) });
      const r = await api('/whatsapp/messages/' + msgId + '/send', { method: 'POST' });
      showToast(r.message || 'Sent via WhatsApp ✅', 'success');
      onClose(); onRefresh();
    } catch (e) { showToast('Send failed: ' + e.message, 'error'); setSending(false); }
  }

  async function escalate() {
    try {
      await api('/whatsapp/messages/' + msgId + '/escalate', { method: 'POST' });
      showToast('Escalated to human agent.', 'success');
      onClose(); onRefresh();
    } catch (e) { showToast('Escalate failed: ' + e.message, 'error'); }
  }

  async function discard() {
    if (!confirm('Delete this WhatsApp message?')) return;
    try {
      await api('/whatsapp/messages/' + msgId, { method: 'DELETE' });
      showToast('Message deleted.', 'success');
      onClose(); onRefresh();
    } catch (e) { showToast('Delete failed: ' + e.message, 'error'); }
  }

  const langLabel = l => ({ ar: '🇸🇦 Arabic', en: '🇬🇧 English', fr: '🇫🇷 French' }[l] || l);

  if (!msg) return (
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
          <h3 style={{ fontSize: '1.05rem', display: 'flex', alignItems: 'center', gap: '.5rem' }}>
            <span style={{ background: '#25D366', borderRadius: 6, padding: '2px 6px', fontSize: '.75rem', color: '#fff', fontWeight: 700 }}>WhatsApp</span>
            Message Review
          </h3>
          <button onClick={onClose} style={{ background: 'none', border: 'none', fontSize: '1.5rem', cursor: 'pointer', color: 'var(--sub)' }}>×</button>
        </div>
        <div className="drawer-body">
          <div className="email-box">
            <div className="email-meta">
              <strong>From:</strong> +{msg.from_number}<br />
              <strong>Received:</strong> {msg.received_at ? new Date(msg.received_at.endsWith('Z') ? msg.received_at : msg.received_at + 'Z').toLocaleString() : '—'}<br />
              <div style={{ marginTop: '.5rem', display: 'flex', gap: '.4rem', flexWrap: 'wrap' }}>
                <span className="badge badge-gray">{msg.category}</span>
                <span className="badge badge-gray">{langLabel(msg.language)}</span>
                <span className={`badge badge-${statusClass(msg.status)}`}>{statusLabel(msg.status)}</span>
              </div>
            </div>
            <div className="email-text">{msg.body}</div>
          </div>

          <label style={{ fontSize: '.85rem', fontWeight: 600, marginTop: '1rem', display: 'block' }}>
            AI Confidence: <span style={{ color: confColor(msg.confidence) }}>{msg.confidence}%</span>
          </label>
          <div style={{ margin: '.5rem 0 1.2rem' }}>
            <div className="conf-bar"><div style={{ width: msg.confidence + '%', background: confColor(msg.confidence) }} /></div>
          </div>

          <div style={{ marginBottom: '1rem' }}>
            <label style={{ fontSize: '.85rem', fontWeight: 600, display: 'block', marginBottom: '.4rem' }}>🌍 Reply Language</label>
            <div style={{ display: 'flex', gap: '.5rem', flexWrap: 'wrap' }}>
              {[{code:'ar',label:'🇸🇦 Arabic'},{code:'en',label:'🇬🇧 English'},{code:'fr',label:'🇫🇷 French'}].map(l => (
                <button key={l.code} onClick={() => setReplyLang(l.code)} style={{ padding: '.35rem .9rem', borderRadius: 20, border: '2px solid ' + (replyLang===l.code?'var(--p)':'var(--border)'), background: replyLang===l.code?'var(--p)':'transparent', color: replyLang===l.code?'#fff':'var(--text)', cursor: 'pointer', fontSize: '.82rem', fontWeight: replyLang===l.code?700:400, transition: 'all .15s' }}>
                  {l.label}
                </button>
              ))}
              <button className="btn btn-outline" style={{ fontSize: '.82rem', padding: '.35rem .9rem' }} onClick={regenerate} disabled={regenerating}>
                {regenerating ? '⏳ Generating…' : '🔄 Regenerate'}
              </button>
            </div>
          </div>

          <label style={{ fontSize: '.85rem', fontWeight: 600 }}>Generated Reply <span style={{ fontSize: '.75rem', color: 'var(--sub)', fontWeight: 400, marginLeft: '.5rem' }}>(edit before sending)</span></label>
          <textarea className="form-control" rows={10} dir={replyLang==='ar'?'rtl':'ltr'} lang={replyLang}
            style={{ marginTop: '.5rem', resize: 'vertical', fontFamily: replyLang==='ar'?"'Tajawal', Arial, sans-serif":'inherit', fontSize: replyLang==='ar'?'1rem':'inherit', lineHeight: replyLang==='ar'?'1.9':'1.6', textAlign: replyLang==='ar'?'right':'left' }}
            value={reply} onChange={e => setReply(e.target.value)} />
        </div>

        <div className="drawer-footer">
          <button className="btn btn-danger" onClick={discard}>Delete</button>
          <button className="btn btn-outline" onClick={escalate}>Escalate to Human</button>
          <button className="btn btn-primary" style={{ marginLeft: 'auto', background: 'linear-gradient(135deg,#25D366,#128C7E)' }} onClick={send} disabled={sending || !reply.trim()}>
            {sending ? '⏳ Sending…' : '💬 Send via WhatsApp'}
          </button>
        </div>
      </div>
    </div>
  );
}

/* ── Email drawer (unchanged) ─────────────────────────────────────────────── */
function EmailDrawer({ emailId, onClose, onRefresh, showToast }) {
  const [email, setEmail] = useState(null);
  const [reply, setReply] = useState('');
  const [sending, setSending] = useState(false);
  const [regenerating, setRegenerating] = useState(false);
  const [replyLang, setReplyLang] = useState('');
  const company = getCompany();
  const companyDefaultLang = company?.default_language || 'ar';

  useEffect(() => {
    api('/emails/' + emailId).then(d => {
      setEmail(d);
      const last = d.replies?.[d.replies.length - 1];
      setReply(last?.reply_body || '');
      const preferredLang = companyDefaultLang && ['ar', 'fr', 'en'].includes(companyDefaultLang)
        ? companyDefaultLang : (d.language || 'ar');
      setReplyLang(preferredLang);
    });
  }, [emailId]);

  async function regenerateReply() {
    if (!email) return;
    setRegenerating(true);
    try {
      const r = await api('/emails/' + emailId + '/regenerate', { method: 'POST', body: JSON.stringify({ language: replyLang }) });
      setReply(r.reply_body || '');
      showToast('Reply regenerated in ' + langLabel(replyLang), 'success');
    } catch (e) { showToast('Regenerate failed: ' + e.message, 'error'); }
    setRegenerating(false);
  }

  async function send() {
    setSending(true);
    try {
      await api('/emails/' + emailId + '/reply', { method: 'PATCH', body: JSON.stringify({ reply_body: reply }) });
      const r = await api('/emails/' + emailId + '/send', { method: 'POST' });
      showToast(r.message || 'Sent successfully!', 'success');
      onClose(); onRefresh();
    } catch (e) { showToast('Send failed: ' + e.message, 'error'); setSending(false); }
  }

  async function escalate() {
    try {
      await api('/emails/' + emailId + '/escalate', { method: 'POST' });
      showToast('Escalated to human agent.', 'success');
      onClose(); onRefresh();
    } catch (e) { showToast('Escalate failed: ' + e.message, 'error'); }
  }

  async function discard() {
    if (!confirm('Delete this email? This action cannot be undone.')) return;
    try {
      await api('/emails/' + emailId, { method: 'DELETE' });
      showToast('Email deleted.', 'success');
      onClose(); onRefresh();
    } catch (e) { showToast('Delete failed: ' + e.message, 'error'); }
  }

  function langLabel(l) { return { ar: '🇸🇦 Arabic', fr: '🇫🇷 French', en: '🇬🇧 English' }[l] || l; }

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
              <strong>Received:</strong> {email.received_at ? new Date(email.received_at.endsWith('Z') ? email.received_at : email.received_at + 'Z').toLocaleString() : '—'}<br />
              <div style={{ marginTop: '.5rem', display: 'flex', gap: '.4rem', flexWrap: 'wrap' }}>
                <span className="badge badge-gray">{email.category}</span>
                <span className="badge badge-gray">{langLabel(email.language)}</span>
                <span className={`badge badge-${statusClass(email.status)}`}>{statusLabel(email.status)}</span>
              </div>
            </div>
            <div className="email-text">{email.body}</div>
          </div>

          <label style={{ fontSize: '.85rem', fontWeight: 600, marginTop: '1rem', display: 'block' }}>
            AI Confidence: <span style={{ color: confColor(email.confidence) }}>{email.confidence}%</span>
          </label>
          <div style={{ margin: '.5rem 0 1.2rem' }}>
            <div className="conf-bar"><div style={{ width: email.confidence + '%', background: confColor(email.confidence) }} /></div>
          </div>

          {email.status !== 'ignored' && (
            <div style={{ marginBottom: '1rem' }}>
              <label style={{ fontSize: '.85rem', fontWeight: 600, display: 'block', marginBottom: '.4rem' }}>
                🌍 Reply Language <span style={{ fontSize: '.75rem', color: 'var(--sub)', fontWeight: 400, marginLeft: '.5rem' }}>(overrides auto-detection for this reply)</span>
              </label>
              <div style={{ display: 'flex', gap: '.5rem', alignItems: 'center', flexWrap: 'wrap' }}>
                {[{code:'ar',label:'🇸🇦 Arabic'},{code:'en',label:'🇬🇧 English'},{code:'fr',label:'🇫🇷 French'}].map(l => (
                  <button key={l.code} onClick={() => setReplyLang(l.code)} style={{ padding: '.35rem .9rem', borderRadius: 20, border: '2px solid ' + (replyLang===l.code?'var(--p)':'var(--border)'), background: replyLang===l.code?'var(--p)':'transparent', color: replyLang===l.code?'#fff':'var(--text)', cursor: 'pointer', fontSize: '.82rem', fontWeight: replyLang===l.code?700:400, transition: 'all .15s' }}>
                    {l.label}
                  </button>
                ))}
                <button className="btn btn-outline" style={{ fontSize: '.82rem', padding: '.35rem .9rem' }} onClick={regenerateReply} disabled={regenerating} title="Regenerate the AI reply in the selected language">
                  {regenerating ? '⏳ Generating…' : '🔄 Regenerate Reply'}
                </button>
              </div>
            </div>
          )}

          <label style={{ fontSize: '.85rem', fontWeight: 600 }}>Generated Reply <span style={{ fontSize: '.75rem', color: 'var(--sub)', fontWeight: 400, marginLeft: '.5rem' }}>(edit before sending)</span></label>
          <textarea className="form-control" rows={10} dir={replyLang==='ar'?'rtl':'ltr'} lang={replyLang}
            style={{ marginTop: '.5rem', resize: 'vertical', fontFamily: replyLang==='ar'?"'Tajawal', Arial, sans-serif":'inherit', fontSize: replyLang==='ar'?'1rem':'inherit', lineHeight: replyLang==='ar'?'1.9':'1.6', textAlign: replyLang==='ar'?'right':'left' }}
            value={reply} onChange={e => setReply(e.target.value)} />
        </div>

        <div className="drawer-footer">
          <button className="btn btn-danger" onClick={discard}>Delete</button>
          {email.status !== 'ignored' && (
            <>
              <button className="btn btn-outline" onClick={escalate}>Escalate to Human</button>
              <button className="btn btn-primary" style={{ marginLeft: 'auto' }} onClick={send} disabled={sending || !reply.trim()}>
                {sending ? '⏳ Sending…' : '✉️ Send Reply'}
              </button>
            </>
          )}
          {email.status === 'ignored' && (
            <span style={{ marginLeft: 'auto', fontSize: '.8rem', color: 'var(--sub)', fontStyle: 'italic' }}>
              🤖 Automated sender — no reply needed
            </span>
          )}
        </div>
      </div>
    </div>
  );
}

/* ── Main Inbox page ──────────────────────────────────────────────────────── */
export default function Inbox({ showToast }) {
  const [tab,            setTab]           = useState('email');   // 'email' | 'whatsapp'
  const [emails,         setEmails]        = useState([]);
  const [waMessages,     setWaMessages]    = useState([]);
  const [page,           setPage]          = useState(1);
  const [pages,          setPages]         = useState(1);
  const [total,          setTotal]         = useState(0);
  const [status,         setStatus]        = useState('');
  const [search,         setSearch]        = useState('');
  const [drawerEmailId,  setDrawerEmailId] = useState(null);
  const [drawerWaId,     setDrawerWaId]    = useState(null);
  const [loading,        setLoading]       = useState(false);

  async function loadEmails(p = page) {
    setLoading(true);
    try {
      const params = new URLSearchParams({ page: p, ...(status ? { status } : {}), ...(search ? { search } : {}) });
      const d = await api('/emails?' + params);
      setEmails(d.emails); setPages(d.pages); setTotal(d.total); setPage(p);
    } catch (e) { showToast('Failed to load emails: ' + e.message, 'error'); }
    setLoading(false);
  }

  async function loadWaMessages(p = page) {
    setLoading(true);
    try {
      const params = new URLSearchParams({ page: p, ...(status ? { status } : {}), ...(search ? { search } : {}) });
      const d = await api('/whatsapp/messages?' + params);
      setWaMessages(d.messages); setPages(d.pages); setTotal(d.total); setPage(p);
    } catch (e) { showToast('Failed to load WhatsApp messages: ' + e.message, 'error'); }
    setLoading(false);
  }

  useEffect(() => {
    setPage(1); setStatus(''); setSearch('');
    if (tab === 'email') loadEmails(1);
    else loadWaMessages(1);
  }, [tab]);

  useEffect(() => {
    if (tab === 'email') loadEmails(1);
    else loadWaMessages(1);
  }, [status]);

  const load = (p) => tab === 'email' ? loadEmails(p) : loadWaMessages(p);

  const TAB_BTN = (id, label) => (
    <button onClick={() => setTab(id)} style={{ padding: '.5rem 1.2rem', borderRadius: 9, border: '1.5px solid ' + (tab===id?'var(--p)':'var(--border)'), background: tab===id?'var(--p)':'transparent', color: tab===id?'#fff':'var(--sub)', fontWeight: 700, fontSize: '.85rem', cursor: 'pointer', transition: 'all .15s', fontFamily: 'inherit' }}>
      {label}
    </button>
  );

  return (
    <div className="page-content">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem', flexWrap: 'wrap', gap: '1rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '1rem', flexWrap: 'wrap' }}>
          <h2 className="page-title" style={{ margin: 0 }}>
            Inbox
            {total > 0 && <span style={{ fontSize: '.75rem', fontWeight: 400, color: 'var(--sub)', marginLeft: '.6rem' }}>({total})</span>}
          </h2>
          <div style={{ display: 'flex', gap: '.5rem' }}>
            {TAB_BTN('email',     '✉️ Email')}
            {TAB_BTN('whatsapp',  '💬 WhatsApp')}
          </div>
        </div>
        <div style={{ display: 'flex', gap: '.6rem' }}>
          <input className="form-control" style={{ width: 180 }} placeholder={tab === 'email' ? 'Search emails…' : 'Search messages…'} value={search}
            onChange={e => setSearch(e.target.value)} onKeyDown={e => e.key === 'Enter' && load(1)} />
          <select className="form-control" style={{ width: 160 }} value={status} onChange={e => setStatus(e.target.value)}>
            <option value="">All Status</option>
            <option value="pending_review">Needs Review</option>
            <option value="auto_replied">Auto Replied</option>
            <option value="sent">Sent</option>
            <option value="escalated">Escalated</option>
            <option value="failed">Failed</option>
            {tab === 'email' && <option value="ignored">Ignored (Auto)</option>}
          </select>
          <button className="btn btn-outline" onClick={() => load(1)} disabled={loading}>{loading ? '…' : '🔄'}</button>
        </div>
      </div>

      {/* ── Email table ── */}
      {tab === 'email' && (
        <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
          <div className="tbl-wrap">
            <table className="tbl">
              <thead><tr><th>Sender</th><th>Subject</th><th>Category</th><th>Lang</th><th>Status</th><th>Conf</th><th>Time</th></tr></thead>
              <tbody>
                {loading ? <tr><td colSpan={7} style={{ textAlign:'center', padding:'2.5rem', color:'var(--sub)' }}>Loading…</td></tr>
                  : emails.length === 0 ? <tr><td colSpan={7} style={{ textAlign:'center', padding:'2.5rem', color:'var(--sub)' }}>No emails found.</td></tr>
                  : emails.map(e => (
                    <tr key={e.id} onClick={() => setDrawerEmailId(e.id)} style={{ cursor: 'pointer' }}>
                      <td style={{ maxWidth:160, overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap' }}>{e.sender}</td>
                      <td style={{ color:'var(--sub)', maxWidth:200, overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap' }}>{e.subject || '(no subject)'}</td>
                      <td><span className={`badge badge-${catClass(e.category)}`}>{e.category}</span></td>
                      <td>{e.language==='ar'?'🇸🇦':e.language==='fr'?'🇫🇷':'🇬🇧'}</td>
                      <td><span className={`badge badge-${statusClass(e.status)}`}>{statusLabel(e.status)}</span></td>
                      <td style={{ color: confColor(e.confidence) }}>{e.confidence}%</td>
                      <td style={{ color:'var(--sub)', whiteSpace:'nowrap' }}>{timeAgo(e.received_at)}</td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
          <div style={{ padding:'.9rem 1rem', display:'flex', justifyContent:'space-between', alignItems:'center', borderTop:'1px solid var(--border)' }}>
            <span style={{ fontSize:'.84rem', color:'var(--sub)' }}>Page {page} of {pages} ({total} emails)</span>
            <div style={{ display:'flex', gap:'.5rem' }}>
              <button className="btn btn-outline" onClick={() => load(Math.max(1, page-1))} disabled={page<=1||loading}>Prev</button>
              <button className="btn btn-outline" onClick={() => load(Math.min(pages, page+1))} disabled={page>=pages||loading}>Next</button>
            </div>
          </div>
        </div>
      )}

      {/* ── WhatsApp table ── */}
      {tab === 'whatsapp' && (
        <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
          <div className="tbl-wrap">
            <table className="tbl">
              <thead><tr><th>From Number</th><th>Message</th><th>Category</th><th>Lang</th><th>Status</th><th>Conf</th><th>Time</th></tr></thead>
              <tbody>
                {loading ? <tr><td colSpan={7} style={{ textAlign:'center', padding:'2.5rem', color:'var(--sub)' }}>Loading…</td></tr>
                  : waMessages.length === 0 ? (
                    <tr><td colSpan={7} style={{ textAlign:'center', padding:'3rem', color:'var(--sub)' }}>
                      <div style={{ fontSize:'2rem', marginBottom:'.5rem' }}>💬</div>
                      No WhatsApp messages yet.<br />
                      <span style={{ fontSize:'.8rem' }}>Connect WhatsApp in Settings to start receiving messages.</span>
                    </td></tr>
                  ) : waMessages.map(m => (
                    <tr key={m.id} onClick={() => setDrawerWaId(m.id)} style={{ cursor: 'pointer' }}>
                      <td style={{ fontWeight:600 }}>+{m.from_number}</td>
                      <td style={{ color:'var(--sub)', maxWidth:220, overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap' }}>{m.body}</td>
                      <td><span className={`badge badge-${catClass(m.category)}`}>{m.category}</span></td>
                      <td>{m.language==='ar'?'🇸🇦':m.language==='fr'?'🇫🇷':'🇬🇧'}</td>
                      <td><span className={`badge badge-${statusClass(m.status)}`}>{statusLabel(m.status)}</span></td>
                      <td style={{ color: confColor(m.confidence) }}>{m.confidence}%</td>
                      <td style={{ color:'var(--sub)', whiteSpace:'nowrap' }}>{timeAgo(m.received_at)}</td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
          <div style={{ padding:'.9rem 1rem', display:'flex', justifyContent:'space-between', alignItems:'center', borderTop:'1px solid var(--border)' }}>
            <span style={{ fontSize:'.84rem', color:'var(--sub)' }}>Page {page} of {pages} ({total} messages)</span>
            <div style={{ display:'flex', gap:'.5rem' }}>
              <button className="btn btn-outline" onClick={() => load(Math.max(1, page-1))} disabled={page<=1||loading}>Prev</button>
              <button className="btn btn-outline" onClick={() => load(Math.min(pages, page+1))} disabled={page>=pages||loading}>Next</button>
            </div>
          </div>
        </div>
      )}

      {drawerEmailId && <EmailDrawer emailId={drawerEmailId} onClose={() => setDrawerEmailId(null)} onRefresh={() => loadEmails(page)} showToast={showToast} />}
      {drawerWaId    && <WaDrawer   msgId={drawerWaId}    onClose={() => setDrawerWaId(null)}    onRefresh={() => loadWaMessages(page)} showToast={showToast} />}
    </div>
  );
}


function EmailDrawer({ emailId, onClose, onRefresh, showToast }) {
  const [email, setEmail] = useState(null);
  const [reply, setReply] = useState('');
  const [sending, setSending] = useState(false);
  const [regenerating, setRegenerating] = useState(false);
  const [replyLang, setReplyLang] = useState('');

  // Get company default language from localStorage
  const company = getCompany();
  const companyDefaultLang = company?.default_language || 'ar';

  useEffect(() => {
    api('/emails/' + emailId).then(d => {
      setEmail(d);
      const last = d.replies?.[d.replies.length - 1];
      setReply(last?.reply_body || '');
      // Set reply language: company preference if set, else email language
      const preferredLang = companyDefaultLang && ['ar', 'fr', 'en'].includes(companyDefaultLang)
        ? companyDefaultLang
        : (d.language || 'ar');
      setReplyLang(preferredLang);
    });
  }, [emailId]);

  async function regenerateReply() {
    if (!email) return;
    setRegenerating(true);
    try {
      const r = await api('/emails/' + emailId + '/regenerate', {
        method: 'POST',
        body: JSON.stringify({ language: replyLang }),
      });
      setReply(r.reply_body || '');
      showToast('Reply regenerated in ' + langLabel(replyLang), 'success');
    } catch (e) {
      showToast('Regenerate failed: ' + e.message, 'error');
    } finally {
      setRegenerating(false);
    }
  }

  async function send() {
    setSending(true);
    try {
      // First update the reply body in DB
      await api('/emails/' + emailId + '/reply', {
        method: 'PATCH',
        body: JSON.stringify({ reply_body: reply }),
      });
      // Then send
      const r = await api('/emails/' + emailId + '/send', { method: 'POST' });
      showToast(r.message || 'Sent successfully!', 'success');
      onClose(); onRefresh();
    } catch (e) {
      showToast('Send failed: ' + e.message, 'error');
      setSending(false);
    }
  }

  async function escalate() {
    try {
      await api('/emails/' + emailId + '/escalate', { method: 'POST' });
      showToast('Escalated to human agent.', 'success');
      onClose(); onRefresh();
    } catch (e) {
      showToast('Escalate failed: ' + e.message, 'error');
    }
  }

  async function discard() {
    if (!confirm('Delete this email? This action cannot be undone.')) return;
    try {
      await api('/emails/' + emailId, { method: 'DELETE' });
      showToast('Email deleted.', 'success');
      onClose(); onRefresh();
    } catch (e) {
      showToast('Delete failed: ' + e.message, 'error');
    }
  }

  function langLabel(l) {
    return { ar: '🇸🇦 Arabic', fr: '🇫🇷 French', en: '🇬🇧 English' }[l] || l;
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
          {/* Email Info */}
          <div className="email-box">
            <div className="email-meta">
              <strong>From:</strong> {email.sender}<br />
              <strong>Subject:</strong> {email.subject}<br />
              <strong>Received:</strong> {email.received_at ? new Date(email.received_at.endsWith('Z') ? email.received_at : email.received_at + 'Z').toLocaleString() : '—'}<br />
              <div style={{ marginTop: '.5rem', display: 'flex', gap: '.4rem', flexWrap: 'wrap' }}>
                <span className="badge badge-gray">{email.category}</span>
                <span className="badge badge-gray">{langLabel(email.language)}</span>
                <span className={`badge badge-${statusClass(email.status)}`}>{statusLabel(email.status)}</span>
              </div>
            </div>
            <div className="email-text">{email.body}</div>
          </div>

          {/* Confidence */}
          <label style={{ fontSize: '.85rem', fontWeight: 600, marginTop: '1rem', display: 'block' }}>
            AI Confidence: <span style={{ color: confColor(email.confidence) }}>{email.confidence}%</span>
          </label>
          <div style={{ margin: '.5rem 0 1.2rem' }}>
            <div className="conf-bar">
              <div style={{ width: email.confidence + '%', background: confColor(email.confidence) }} />
            </div>
          </div>

          {/* Reply Language Selector */}
          {email.status !== 'ignored' && (
            <div style={{ marginBottom: '1rem' }}>
              <label style={{ fontSize: '.85rem', fontWeight: 600, display: 'block', marginBottom: '.4rem' }}>
                🌍 Reply Language
                <span style={{ fontSize: '.75rem', color: 'var(--sub)', fontWeight: 400, marginLeft: '.5rem' }}>
                  (overrides auto-detection for this reply)
                </span>
              </label>
              <div style={{ display: 'flex', gap: '.5rem', alignItems: 'center', flexWrap: 'wrap' }}>
                {[
                  { code: 'ar', label: '🇸🇦 Arabic' },
                  { code: 'en', label: '🇬🇧 English' },
                  { code: 'fr', label: '🇫🇷 French' },
                ].map(l => (
                  <button
                    key={l.code}
                    onClick={() => setReplyLang(l.code)}
                    style={{
                      padding: '.35rem .9rem',
                      borderRadius: 20,
                      border: '2px solid ' + (replyLang === l.code ? 'var(--p)' : 'var(--border)'),
                      background: replyLang === l.code ? 'var(--p)' : 'transparent',
                      color: replyLang === l.code ? '#fff' : 'var(--text)',
                      cursor: 'pointer',
                      fontSize: '.82rem',
                      fontWeight: replyLang === l.code ? 700 : 400,
                      transition: 'all .15s',
                    }}
                  >
                    {l.label}
                  </button>
                ))}
                <button
                  className="btn btn-outline"
                  style={{ fontSize: '.82rem', padding: '.35rem .9rem' }}
                  onClick={regenerateReply}
                  disabled={regenerating}
                  title="Regenerate the AI reply in the selected language"
                >
                  {regenerating ? '⏳ Generating…' : '🔄 Regenerate Reply'}
                </button>
              </div>
            </div>
          )}

          {/* Reply Editor */}
          <label style={{ fontSize: '.85rem', fontWeight: 600 }}>
            Generated Reply
            <span style={{ fontSize: '.75rem', color: 'var(--sub)', fontWeight: 400, marginLeft: '.5rem' }}>
              (edit before sending)
            </span>
          </label>
          <textarea
            className="form-control"
            rows={10}
            dir={replyLang === 'ar' ? 'rtl' : 'ltr'}
            lang={replyLang}
            style={{
              marginTop: '.5rem',
              resize: 'vertical',
              fontFamily: replyLang === 'ar' ? "'Tajawal', Arial, sans-serif" : 'inherit',
              fontSize: replyLang === 'ar' ? '1rem' : 'inherit',
              lineHeight: replyLang === 'ar' ? '1.9' : '1.6',
              textAlign: replyLang === 'ar' ? 'right' : 'left',
            }}
            value={reply}
            onChange={e => setReply(e.target.value)}
          />
        </div>

        <div className="drawer-footer">
          <button className="btn btn-danger" onClick={discard}>Delete</button>
          {email.status !== 'ignored' && (
            <>
              <button className="btn btn-outline" onClick={escalate}>Escalate to Human</button>
              {/* WhatsApp reply button */}
              {company?.whatsapp_number && (
                <a
                  href={`https://wa.me/${company.whatsapp_number.replace(/[^0-9]/g, '')}?text=${encodeURIComponent('Re: ' + (email.subject || '') + '\n\nHello,')}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn"
                  style={{ background: '#25D366', color: '#fff', textDecoration: 'none' }}
                >
                  💬 WhatsApp
                </a>
              )}
              <button
                className="btn btn-primary"
                style={{ marginLeft: 'auto' }}
                onClick={send}
                disabled={sending || !reply.trim()}
              >
                {sending ? '⏳ Sending…' : '✉️ Send Reply'}
              </button>
            </>
          )}
          {email.status === 'ignored' && (
            <span style={{ marginLeft: 'auto', fontSize: '.8rem', color: 'var(--sub)', fontStyle: 'italic' }}>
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
  const [loading, setLoading] = useState(false);

  async function load(p = page) {
    setLoading(true);
    try {
      const params = new URLSearchParams({ page: p, ...(status ? { status } : {}), ...(search ? { search } : {}) });
      const d = await api('/emails?' + params);
      setEmails(d.emails); setPages(d.pages); setTotal(d.total); setPage(p);
    } catch (e) {
      showToast('Failed to load emails: ' + e.message, 'error');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { load(1); }, [status]);

  return (
    <div className="page-content">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem' }}>
        <h2 className="page-title" style={{ margin: 0 }}>
          Inbox
          {total > 0 && <span style={{ fontSize: '.75rem', fontWeight: 400, color: 'var(--sub)', marginLeft: '.6rem' }}>({total} emails)</span>}
        </h2>
        <div style={{ display: 'flex', gap: '.6rem' }}>
          <input
            className="form-control" style={{ width: 200 }}
            placeholder="Search emails…"
            value={search}
            onChange={e => setSearch(e.target.value)}
            onKeyDown={e => e.key === 'Enter' && load(1)}
          />
          <select className="form-control" style={{ width: 170 }} value={status} onChange={e => setStatus(e.target.value)}>
            <option value="">All Status</option>
            <option value="pending_review">Needs Review</option>
            <option value="auto_replied">Auto Replied</option>
            <option value="sent">Sent</option>
            <option value="escalated">Escalated</option>
            <option value="failed">Failed</option>
            <option value="ignored">Ignored (Auto)</option>
          </select>
          <button className="btn btn-outline" onClick={() => load(1)} disabled={loading}>
            {loading ? '…' : '🔄'}
          </button>
        </div>
      </div>

      <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
        <div className="tbl-wrap">
          <table className="tbl">
            <thead>
              <tr>
                <th>Sender</th>
                <th>Subject</th>
                <th>Category</th>
                <th>Lang</th>
                <th>Status</th>
                <th>Conf</th>
                <th>Time</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr><td colSpan={7} style={{ textAlign: 'center', padding: '2.5rem', color: 'var(--sub)' }}>Loading…</td></tr>
              ) : emails.length === 0 ? (
                <tr><td colSpan={7} style={{ textAlign: 'center', padding: '2.5rem', color: 'var(--sub)' }}>No emails found.</td></tr>
              ) : emails.map(e => (
                <tr key={e.id} onClick={() => setDrawerEmailId(e.id)} style={{ cursor: 'pointer' }}>
                  <td style={{ maxWidth: 160, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{e.sender}</td>
                  <td style={{ color: 'var(--sub)', maxWidth: 200, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{e.subject || '(no subject)'}</td>
                  <td><span className={`badge badge-${catClass(e.category)}`}>{e.category}</span></td>
                  <td>{e.language === 'ar' ? '🇸🇦' : e.language === 'fr' ? '🇫🇷' : '🇬🇧'}</td>
                  <td><span className={`badge badge-${statusClass(e.status)}`}>{statusLabel(e.status)}</span></td>
                  <td style={{ color: confColor(e.confidence) }}>{e.confidence}%</td>
                  <td style={{ color: 'var(--sub)', whiteSpace: 'nowrap' }}>{timeAgo(e.received_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div style={{ padding: '.9rem 1rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderTop: '1px solid var(--border)' }}>
          <span style={{ fontSize: '.84rem', color: 'var(--sub)' }}>Page {page} of {pages} ({total} emails)</span>
          <div style={{ display: 'flex', gap: '.5rem' }}>
            <button className="btn btn-outline" onClick={() => load(Math.max(1, page - 1))} disabled={page <= 1 || loading}>Prev</button>
            <button className="btn btn-outline" onClick={() => load(Math.min(pages, page + 1))} disabled={page >= pages || loading}>Next</button>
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
