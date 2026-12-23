// src/components/TryAI.jsx — ask the AI a sample customer question; nothing is sent to anyone
import { useState } from 'react';
import { api } from '../api';
import { Icon, Alert } from './ui';

const EXAMPLES = ['What are your opening hours?', 'كم سعر التوصيل؟', 'Can I return an item after a week?'];

export default function TryAI({ onDone, onNav, compact = false }) {
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState(null);
  const [err, setErr] = useState('');

  async function ask(text) {
    const message = (text ?? q).trim();
    if (message.length < 2) return;
    setQ(message); setBusy(true); setErr(''); setRes(null);
    try { const d = await api('/account/try-ai', { method: 'POST', body: JSON.stringify({ message }) }); setRes(d); onDone?.(); }
    catch (e) { setErr(e.message); }
    setBusy(false);
  }

  return (
    <section className={`try-ai card ${compact ? 'compact' : ''}`}>
      <div className="card-head"><div><h3><Icon name="spark" size={16} /> Try the AI</h3><p>Type a question your customers often ask. Royaa drafts the reply from your knowledge; nothing is sent.</p></div></div>
      <form onSubmit={e => { e.preventDefault(); ask(); }} className="try-row">
        <input value={q} onChange={e => setQ(e.target.value)} placeholder="e.g. Do you deliver to Riyadh?" maxLength={2000} aria-label="Sample customer question" />
        <button className="btn primary" disabled={busy || q.trim().length < 2}>{busy ? 'Writing…' : 'Draft reply'}</button>
      </form>
      {!res && !busy && <div className="try-examples">{EXAMPLES.map(x => <button key={x} type="button" onClick={() => ask(x)}>{x}</button>)}</div>}
      <Alert>{err}</Alert>
      {res && (
        <div className="try-result">
          <div className="bubble" dir="auto">{res.reply}</div>
          <p className="try-meta">
            {res.would_send ? <><Icon name="check" size={13} /> With your current settings this reply would be sent automatically.</>
              : <><Icon name="clock" size={13} /> This one would wait for your approval{res.review_reason ? `: ${res.review_reason}` : '.'}</>}
          </p>
          {!res.uses_knowledge && <p className="try-tip">Tip: replies get specific once you add your prices, policies and FAQs. <button className="link-btn" onClick={() => onNav?.('knowledge')}>Add knowledge</button></p>}
        </div>
      )}
    </section>
  );
}
