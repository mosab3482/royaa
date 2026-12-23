// src/pages/Inbox.jsx — Email + chat inbox (WhatsApp, Messenger, Instagram)
import { useEffect, useState } from 'react';
import { api, timeAgo } from '../api';
import { Icon, Status, Loader } from '../components/ui';
import { initials, senderName, LANG_LABEL } from '../lib/shared';
import ReviewPanel from '../components/ReviewPanel';

const CHANNEL = { whatsapp: ['whatsapp', 'WhatsApp'], messenger: ['messenger', 'Messenger'], instagram: ['instagram', 'Instagram'] };
const chatName = (m) => (m.channel || 'whatsapp') === 'whatsapp' ? '+' + m.from_number : `${CHANNEL[m.channel][1]} customer ·${String(m.from_number).slice(-4)}`;

function QuickReply({ emailId, onClose, onRefresh, showToast }) {
  const [reply, setReply] = useState('');
  const [sending, setSending] = useState(false);

  useEffect(() => {
    api('/emails/' + emailId).then(d => setReply(d.replies?.[d.replies.length - 1]?.reply_body || '')).catch(() => {});
  }, [emailId]);

  async function send() {
    setSending(true);
    try {
      await api('/emails/' + emailId + '/reply', { method: 'PATCH', body: JSON.stringify({ reply_body: reply }) });
      await api('/emails/' + emailId + '/send', { method: 'POST' });
      showToast('Reply sent successfully', 'success');
      onClose(); onRefresh();
    } catch (e) { showToast('Send failed: ' + e.message, 'error'); setSending(false); }
  }

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal" style={{ maxWidth: 520 }} onClick={e => e.stopPropagation()}>
        <header><h3>Quick reply</h3><button onClick={onClose} aria-label="Close"><Icon name="x" size={16} /></button></header>
        <div className="modal-body"><textarea value={reply} onChange={e => setReply(e.target.value)} placeholder="Type your reply…" autoFocus /></div>
        <footer>
          <button className="btn soft" onClick={onClose}>Cancel</button>
          <button className="btn primary" onClick={send} disabled={sending || !reply.trim()}>{sending ? 'Sending…' : <>Send reply <Icon name="send" size={15} /></>}</button>
        </footer>
      </div>
    </div>
  );
}

function pageList(page, pages) {
  if (pages <= 7) return Array.from({ length: pages }, (_, i) => i + 1);
  const set = new Set([1, 2, page - 1, page, page + 1, pages - 1, pages].filter(p => p >= 1 && p <= pages));
  const arr = [...set].sort((a, b) => a - b);
  const out = [];
  arr.forEach((p, i) => { if (i && p - arr[i - 1] > 1) out.push('…' + p); out.push(p); });
  return out;
}

export default function Inbox({ showToast, onNav }) {
  const [tab,       setTab]       = useState('email');
  const [rows,      setRows]      = useState([]);
  const [page,      setPage]      = useState(1);
  const [pages,     setPages]     = useState(1);
  const [total,     setTotal]     = useState(0);
  const [counts,    setCounts]    = useState({ email: null, whatsapp: null });
  const [status,    setStatus]    = useState('');
  const [search,    setSearch]    = useState('');
  const [loading,   setLoading]   = useState(false);
  const [review,    setReview]    = useState(null);     // { kind, id }
  const [quickId,   setQuickId]   = useState(null);
  const [selected,  setSelected]  = useState(new Set());
  const [bulkBusy,  setBulkBusy]  = useState(false);

  async function load(p = page, t = tab, st = status, q = search) {
    setLoading(true);
    try {
      const params = new URLSearchParams({ page: p, ...(st ? { status: st } : {}), ...(q ? { search: q } : {}) });
      const d = await api((t === 'email' ? '/emails?' : '/whatsapp/messages?') + params);
      setRows((t === 'email' ? d.emails : d.messages) || []);
      setPages(d.pages || 1); setTotal(d.total || 0); setPage(p);
      if (!st && !q) setCounts(c => ({ ...c, [t]: d.total || 0 }));
      setSelected(new Set());
    } catch (e) { showToast('Failed to load messages: ' + e.message, 'error'); }
    setLoading(false);
  }

  useEffect(() => { setStatus(''); setSearch(''); load(1, tab, '', ''); }, [tab]);

  const isEmail = tab === 'email';
  const refresh = () => load(page);

  async function bulkDelete() {
    if (!confirm(`Delete ${selected.size} emails? This cannot be undone.`)) return;
    setBulkBusy(true);
    let n = 0;
    for (const id of selected) { try { await api('/emails/' + id, { method: 'DELETE' }); n++; } catch { /* keep going */ } }
    setBulkBusy(false);
    showToast(`${n} email${n === 1 ? '' : 's'} deleted.`, 'success');
    load(page);
  }

  const toggle = (id, on) => { const s = new Set(selected); on ? s.add(id) : s.delete(id); setSelected(s); };

  return (
    <main className="page inbox-page">
      <div className="page-title">
        <div><h1>Inbox</h1><p>{total.toLocaleString()} {isEmail ? 'conversations' : 'chat messages'}{status || search ? ' matching your filters' : ''}</p></div>
        <button className="btn soft" onClick={refresh} disabled={loading}><span className="refresh">↻</span> {loading ? 'Refreshing…' : 'Refresh'}</button>
      </div>

      <div className="inbox-toolbar">
        <div className="channel-tabs">
          <button className={isEmail ? 'active' : ''} onClick={() => setTab('email')}><Icon name="inbox" size={17} /> Email {counts.email !== null && <b>{counts.email}</b>}</button>
          <button className={!isEmail ? 'active' : ''} onClick={() => setTab('whatsapp')}><Icon name="messenger" size={17} /> Chats {counts.whatsapp !== null && <b>{counts.whatsapp}</b>}</button>
        </div>
        <form className="filters" onSubmit={e => { e.preventDefault(); load(1); }}>
          <label><Icon name="search" size={18} /><input placeholder="Search conversations…" value={search} onChange={e => setSearch(e.target.value)} /></label>
          <select value={status} onChange={e => { setStatus(e.target.value); load(1, tab, e.target.value); }}>
            <option value="">All statuses</option>
            <option value="pending_review">Needs Review</option>
            <option value="auto_replied">Auto Replied</option>
            <option value="sent">Sent</option>
            <option value="escalated">Escalated</option>
            <option value="failed">Failed</option>
            {isEmail && <option value="ignored">Ignored</option>}
          </select>
        </form>
      </div>

      {!loading && rows.length === 0 && !status && !search ? (
        <div className="empty-state">
          <span><Icon name={isEmail ? 'inbox' : 'whatsapp'} size={30} /></span>
          <h3>{isEmail ? 'No emails yet' : 'No chat messages yet'}</h3>
          <p>{isEmail ? 'Connect your inbox in Settings and new messages will appear here.' : 'Connect WhatsApp, Messenger or Instagram and every chat lands here.'}</p>
          <button className="btn primary" onClick={() => onNav('settings')}>{isEmail ? 'Connect your inbox' : 'Connect a channel'}</button>
        </div>
      ) : (
        <div className="message-table card">
          {isEmail && selected.size > 0 && (
            <div className="bulk-bar">
              {selected.size} selected
              <button className="btn danger-soft" onClick={bulkDelete} disabled={bulkBusy}><Icon name="trash" size={13} /> {bulkBusy ? 'Deleting…' : 'Delete selected'}</button>
              <button className="btn soft" onClick={() => setSelected(new Set())}>Clear</button>
            </div>
          )}

          {isEmail ? (
            <div className="table-head">
              <span><input type="checkbox" aria-label="Select all" checked={rows.length > 0 && selected.size === rows.length} onChange={e => setSelected(e.target.checked ? new Set(rows.map(r => r.id)) : new Set())} /></span>
              <span>Sender & subject</span><span>Category</span><span>Language</span><span>Status</span><span>Received</span><span />
            </div>
          ) : (
            <div className="table-head wa"><span>From & message</span><span>Category</span><span>Language</span><span>Status</span><span>Received</span><span /></div>
          )}

          {loading ? <Loader /> : rows.length === 0 ? (
            <div className="muted-empty"><Icon name="search" size={26} /><b>No messages found</b>Try a different search or status filter.</div>
          ) : rows.map((m, i) => {
            const name = isEmail ? senderName(m.sender) : chatName(m);
            const open = () => setReview({ kind: tab, id: m.id });
            return isEmail ? (
              <div className="table-row" role="button" tabIndex={0} key={m.id} onClick={open} onKeyDown={e => e.key === 'Enter' && open()}>
                <span onClick={e => e.stopPropagation()}><input type="checkbox" aria-label={`Select ${name}`} checked={selected.has(m.id)} onChange={e => toggle(m.id, e.target.checked)} /></span>
                <span className="sender"><i className={`sender-avatar a${i % 5}`}>{initials(name)}</i><p><b title={m.sender}>{name}</b><small>{m.subject || '(no subject)'}</small></p></span>
                <span><em className="category">{m.category || '—'}</em></span>
                <span>{LANG_LABEL[m.language] || m.language || '—'}</span>
                <span><Status code={m.status} /></span>
                <span>{timeAgo(m.received_at)}</span>
                <span onClick={e => e.stopPropagation()}>
                  {m.status !== 'ignored'
                    ? <button className="quick" onClick={() => setQuickId(m.id)} title="Quick reply" aria-label="Quick reply"><Icon name="send" size={11} /></button>
                    : <Icon name="chevron" size={16} />}
                </span>
              </div>
            ) : (
              <div className="table-row wa" role="button" tabIndex={0} key={m.id} onClick={open} onKeyDown={e => e.key === 'Enter' && open()}>
                <span className="sender"><i className={`sender-avatar a${i % 5}`} title={CHANNEL[m.channel || 'whatsapp'][1]}><Icon name={CHANNEL[m.channel || 'whatsapp'][0]} size={14} /></i><p><b>{name}</b><small>{m.body}</small></p></span>
                <span><em className="category">{m.category || '—'}</em></span>
                <span>{LANG_LABEL[m.language] || m.language || '—'}</span>
                <span><Status code={m.status} /></span>
                <span>{timeAgo(m.received_at)}</span>
                <span><Icon name="chevron" size={16} /></span>
              </div>
            );
          })}

          <div className="pagination">
            <small>Page {page} of {pages} · {total.toLocaleString()} total</small>
            <div>
              <button disabled={page <= 1 || loading} onClick={() => load(page - 1)} aria-label="Previous page">←</button>
              {pageList(page, pages).map(p => typeof p === 'number'
                ? <button key={p} className={p === page ? 'active' : ''} onClick={() => load(p)} disabled={loading}>{p}</button>
                : <button key={p} disabled>…</button>)}
              <button disabled={page >= pages || loading} onClick={() => load(page + 1)} aria-label="Next page">→</button>
            </div>
          </div>
        </div>
      )}

      {review && <ReviewPanel kind={review.kind} id={review.id} onClose={() => setReview(null)} onRefresh={refresh} showToast={showToast} />}
      {quickId && <QuickReply emailId={quickId} onClose={() => setQuickId(null)} onRefresh={refresh} showToast={showToast} />}
    </main>
  );
}
