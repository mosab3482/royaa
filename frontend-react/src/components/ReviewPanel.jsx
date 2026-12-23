// src/components/ReviewPanel.jsx — slide-over review drawer for emails and WhatsApp messages
import { useEffect, useState } from 'react';
import { api, getCompany } from '../api';
import { Icon, Status, Loader } from './ui';
import { initials, senderName, LANG_LABEL } from '../lib/shared';

function toDate(iso) {
  if (!iso) return null;
  return new Date(iso.endsWith('Z') || iso.includes('+') ? iso : iso + 'Z');
}

/**
 * kind: 'email' | 'whatsapp'
 */
export default function ReviewPanel({ kind = 'email', id, onClose, onRefresh, showToast }) {
  const isWa = kind === 'whatsapp';
  const base = isWa ? '/whatsapp/messages/' : '/emails/';
  const [item, setItem] = useState(null);
  const [reply, setReply] = useState('');
  const [lang, setLang] = useState('ar');
  const [sending, setSending] = useState(false);
  const [regenerating, setRegenerating] = useState(false);

  useEffect(() => {
    let alive = true;
    api(base + id).then(d => {
      if (!alive) return;
      setItem(d);
      setReply(d.replies?.[d.replies.length - 1]?.reply_body || '');
      const companyLang = getCompany()?.default_language;
      setLang(!isWa && ['ar', 'en', 'fr'].includes(companyLang) ? companyLang : (d.language || 'ar'));
    }).catch(e => { showToast('Could not load message: ' + e.message, 'error'); onClose(); });
    return () => { alive = false; };
  }, [id]);

  async function regenerate() {
    setRegenerating(true);
    try {
      const r = await api(base + id + '/regenerate', { method: 'POST', body: JSON.stringify({ language: lang }) });
      setReply(r.reply_body || '');
      showToast('Reply regenerated in ' + (LANG_LABEL[lang] || lang), 'success');
    } catch (e) { showToast('Regenerate failed: ' + e.message, 'error'); }
    setRegenerating(false);
  }

  async function send() {
    setSending(true);
    try {
      await api(base + id + '/reply', { method: 'PATCH', body: JSON.stringify({ reply_body: reply }) });
      const r = await api(base + id + '/send', { method: 'POST' });
      showToast(r.message || (isWa ? 'Sent via WhatsApp' : 'Reply sent successfully'), 'success');
      onClose(); onRefresh?.();
    } catch (e) { showToast('Send failed: ' + e.message, 'error'); setSending(false); }
  }

  async function escalate() {
    try {
      await api(base + id + '/escalate', { method: 'POST' });
      showToast('Escalated to a human agent.', 'success');
      onClose(); onRefresh?.();
    } catch (e) { showToast('Escalate failed: ' + e.message, 'error'); }
  }

  async function discard() {
    if (!confirm(isWa ? 'Delete this message?' : 'Delete this email? This action cannot be undone.')) return;
    try {
      await api(base + id, { method: 'DELETE' });
      showToast(isWa ? 'Message deleted.' : 'Email deleted.', 'success');
      onClose(); onRefresh?.();
    } catch (e) { showToast('Delete failed: ' + e.message, 'error'); }
  }

  const name = item ? (isWa ? ((item.channel || 'whatsapp') === 'whatsapp' ? '+' + item.from_number : `${({ messenger: 'Messenger', instagram: 'Instagram' })[item.channel]} customer ·${String(item.from_number).slice(-4)}`) : senderName(item.sender)) : '';
  const ignored = item?.status === 'ignored';
  const chan = { whatsapp: ['whatsapp', 'WhatsApp'], messenger: ['messenger', 'Messenger'], instagram: ['instagram', 'Instagram'] }[item?.channel || 'whatsapp'];
  const waiting = ['pending_review', 'escalated', 'failed'].includes(item?.status);
  const received = toDate(item?.received_at);
  const rtl = lang === 'ar';

  return (
    <div className="panel-overlay" onClick={onClose}>
      <aside className="review-panel" onClick={e => e.stopPropagation()}>
        <header>
          <div>
            <span className="kicker">{isWa ? `REVIEW ${chan[1].toUpperCase()} MESSAGE` : 'REVIEW MESSAGE'}</span>
            <h2>{name || 'Loading…'}</h2>
          </div>
          <button onClick={onClose} aria-label="Close"><Icon name="x" /></button>
        </header>

        {!item ? <Loader /> : (
          <>
            <div className="review-scroll">
              <div className="message-meta">
                <span className="sender-avatar a0">{isWa ? <Icon name={chan[0]} size={15} /> : initials(name)}</span>
                <p><b>{name}</b><small>{isWa ? chan[1] : item.sender}</small></p>
                <time>{received ? received.toLocaleString() : '—'}</time>
              </div>
              {!isWa && <h3>{item.subject || '(no subject)'}</h3>}
              <div className="meta-tags" style={isWa ? { marginTop: 18 } : undefined}>
                {item.category && <em>{item.category}</em>}
                {item.language && <em>{LANG_LABEL[item.language] || item.language}</em>}
                <Status code={item.status} />
              </div>
              <div className={`original-message ${item.language === 'ar' ? 'dir-rtl' : ''}`} dir={item.language === 'ar' ? 'rtl' : 'ltr'} style={{ whiteSpace: 'pre-wrap' }}>
                {item.body}
              </div>

              {ignored ? (
                <div className="ignored-note"><Icon name="check" /> Automated sender, no reply needed.</div>
              ) : (
                <>
                  {waiting && (
                    <div className="review-note">
                      <Icon name="alert" size={16} />
                      <p><b>Royaa waited for you on this one</b><small>{item.review_reason ? item.review_reason + '.' : 'Check the draft below, then send it.'}</small></p>
                    </div>
                  )}
                  <div className="reply-head">
                    <div>
                      <span className="kicker">AI-GENERATED REPLY</span>
                      <p><Icon name="spark" size={14} /> Edit before sending</p>
                    </div>
                    <label>Reply in
                      <select value={lang} onChange={e => setLang(e.target.value)}>
                        <option value="ar">Arabic</option>
                        <option value="en">English</option>
                        <option value="fr">French</option>
                      </select>
                    </label>
                  </div>
                  <div className="reply-editor">
                    <textarea dir={rtl ? 'rtl' : 'ltr'} lang={lang} className={rtl ? 'dir-rtl' : ''} value={reply} onChange={e => setReply(e.target.value)} />
                    <div>
                      <span>{reply.length} characters</span>
                      <button onClick={regenerate} disabled={regenerating}><Icon name="spark" size={14} /> {regenerating ? 'Generating…' : 'Regenerate'}</button>
                    </div>
                  </div>
                </>
              )}
            </div>
            <footer>
              <button className="delete" onClick={discard}>Delete</button>
              {!ignored && <>
                <button className="btn soft" onClick={escalate}>Escalate to human</button>
                <button className="btn primary" onClick={send} disabled={sending || !reply.trim()}>
                  {sending ? 'Sending…' : <>{isWa ? 'Send via WhatsApp' : 'Send reply'} <Icon name="send" size={16} /></>}
                </button>
              </>}
            </footer>
          </>
        )}
      </aside>
    </div>
  );
}
