// src/components/EmailConnect.jsx — connect an inbox: one click with Google/Microsoft, or an app password
import { useEffect, useState } from 'react';
import { api } from '../api';
import { Icon, Field, Alert } from './ui';
import { EMAIL_PRESETS } from '../lib/shared';

const GOOGLE = (
  <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.6 5.4 2.7 13.3l7.9 6.1C12.5 13.6 17.8 9.5 24 9.5z"/><path fill="#4285F4" d="M46.5 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.7c-.6 3-2.3 5.5-4.8 7.2l7.7 6c4.5-4.2 6.9-10.3 6.9-17.7z"/><path fill="#FBBC05" d="M10.6 28.6c-.5-1.4-.8-3-.8-4.6s.3-3.2.8-4.6l-7.9-6.1C1 16.6 0 20.2 0 24s1 7.4 2.7 10.7l7.9-6.1z"/><path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.7-6c-2.1 1.4-4.9 2.3-8.2 2.3-6.2 0-11.5-4.1-13.4-9.9l-7.9 6.1C6.6 42.6 14.6 48 24 48z"/></svg>
);
const MICROSOFT = (
  <svg width="16" height="16" viewBox="0 0 23 23" aria-hidden="true"><path fill="#f25022" d="M1 1h10v10H1z"/><path fill="#7fba00" d="M12 1h10v10H12z"/><path fill="#00a4ef" d="M1 12h10v10H1z"/><path fill="#ffb900" d="M12 12h10v10H12z"/></svg>
);

export default function EmailConnect({ onSaved, beforeOAuth, showToast }) {
  const [providers, setProviders] = useState(null);
  const [manual, setManual] = useState(false);
  const [preset, setPreset] = useState('gmail');
  const [conn, setConn] = useState({ imap_host: 'imap.gmail.com', imap_user: '', smtp_host: 'smtp.gmail.com' });
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState('');
  const [test, setTest] = useState(null);
  const [err, setErr] = useState('');

  useEffect(() => {
    fetch('/api/oauth/providers').then(r => r.json()).then(setProviders).catch(() => setProviders({}));
  }, []);
  const oauth = providers && (providers.google?.configured || providers.microsoft?.configured);
  const showManual = manual || (providers && !oauth);

  async function connectWith(provider) {
    setBusy(provider); setErr('');
    try {
      if (beforeOAuth) await beforeOAuth();
      const d = await api(`/oauth/${provider}/authorize`);
      window.location.assign(d.auth_url);
    } catch (e) { setErr(e.message); setBusy(''); }
  }

  function choose(key) {
    const p = EMAIL_PRESETS.find(x => x.key === key);
    setPreset(key); setTest(null); setErr('');
    setConn(c => ({ ...c, imap_host: p.imap, smtp_host: p.smtp }));
  }

  async function testConn() {
    setBusy('test'); setTest(null);
    try {
      const d = await api('/settings/test-connection', { method: 'POST', body: JSON.stringify({ imap_host: conn.imap_host, imap_user: conn.imap_user, imap_password: password }) });
      setTest({ ok: d.status === 'ok', msg: d.message });
    } catch (e) { setTest({ ok: false, msg: e.message }); }
    setBusy('');
  }

  async function save() {
    setBusy('save'); setErr('');
    try {
      const d = await api('/settings/email-connection', {
        method: 'PUT',
        body: JSON.stringify({ imap_host: conn.imap_host, imap_user: conn.imap_user, imap_password: password,
                               smtp_host: conn.smtp_host, smtp_user: conn.imap_user, smtp_password: password }),
      });
      showToast?.(d.message || 'Email connected.', 'success');
      onSaved?.({ email: conn.imap_user, host: conn.imap_host });
    } catch (e) { setErr(e.message); }
    setBusy('');
  }

  const preset0 = EMAIL_PRESETS.find(x => x.key === preset);
  const p = preset0.key === 'outlook' && !providers?.microsoft?.configured
    ? { ...preset0, title: 'Outlook needs Microsoft sign-in', path: 'Outlook.com, Hotmail and Microsoft 365 no longer accept app passwords, and Microsoft sign-in isn’t switched on here yet. Email support@royaa.site and we’ll help you connect.' }
    : preset0;
  const ready = conn.imap_host && conn.imap_user && password;

  return (
    <div className="email-connect">
      {oauth && (
        <div className="oauth-buttons">
          {providers.google?.configured && (
            <button type="button" className="oauth-btn" onClick={() => connectWith('google')} disabled={!!busy}>
              {GOOGLE}<span><b>{busy === 'google' ? 'Opening Google…' : 'Continue with Google'}</b><small>Gmail and Google Workspace</small></span>
            </button>
          )}
          {providers.microsoft?.configured && (
            <button type="button" className="oauth-btn" onClick={() => connectWith('microsoft')} disabled={!!busy}>
              {MICROSOFT}<span><b>{busy === 'microsoft' ? 'Opening Microsoft…' : 'Continue with Microsoft'}</b><small>Outlook, Hotmail and Microsoft 365</small></span>
            </button>
          )}
          <p className="oauth-note"><Icon name="lock" size={13} /> You sign in on Google’s or Microsoft’s own page. Royaa never sees your password, and you can disconnect at any time.</p>
        </div>
      )}

      {oauth && !showManual && <button type="button" className="link-btn" onClick={() => setManual(true)}>Use another provider or an app password instead</button>}

      {showManual && <>
        {oauth && <div className="or-divider"><span>or connect with an app password</span></div>}
        <div className="providers">
          {EMAIL_PRESETS.map(x => <button type="button" key={x.key} className={preset === x.key ? 'active' : ''} onClick={() => choose(x.key)}><span>{x.label[0]}</span>{x.label}</button>)}
        </div>
        <div className="guide">
          <span>1</span>
          <p><b>{p.title}</b><small>{p.path}</small></p>
          {p.url && <a href={p.url} target="_blank" rel="noopener noreferrer">Open ↗</a>}
        </div>
        <Field label="Email address"><input type="email" value={conn.imap_user} onChange={e => setConn({ ...conn, imap_user: e.target.value })} placeholder="support@yourcompany.com" /></Field>
        <Field label="App password" hint="A 16-character password from your email account’s security page, not your normal password.">
          <input type="password" autoComplete="new-password" value={password} onChange={e => setPassword(e.target.value)} placeholder="•••• •••• •••• ••••" />
        </Field>
        <details className="advanced" open={preset === 'custom'}>
          <summary>Server settings <span>+</span></summary>
          <div className="form-grid">
            <Field label="IMAP host (port 993)"><input value={conn.imap_host} onChange={e => setConn({ ...conn, imap_host: e.target.value })} placeholder="imap.yourcompany.com" /></Field>
            <Field label="SMTP host (port 587)"><input value={conn.smtp_host} onChange={e => setConn({ ...conn, smtp_host: e.target.value })} placeholder="smtp.yourcompany.com" /></Field>
          </div>
        </details>
        {test?.ok && <div className="connection-success"><Icon name="check" /> {test.msg}</div>}
        {test && !test.ok && <Alert>{test.msg}</Alert>}
        <Alert>{err}</Alert>
        <div className="split-actions">
          <button className="btn soft" onClick={testConn} disabled={!!busy || !ready}>{busy === 'test' ? 'Testing…' : 'Test connection'}</button>
          <button className="btn primary" onClick={save} disabled={!!busy || !ready}>{busy === 'save' ? 'Checking and saving…' : 'Connect inbox'}</button>
        </div>
      </>}
      {!showManual && <Alert>{err}</Alert>}
    </div>
  );
}
