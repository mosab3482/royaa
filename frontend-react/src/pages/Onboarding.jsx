// src/pages/Onboarding.jsx — 4-step setup wizard (Royaa redesign)
import { useState } from 'react';
import { api } from '../api';
import { Icon, Logo, Field, Alert } from '../components/ui';
import { EMAIL_PRESETS } from '../lib/shared';

const TONES = ['professional', 'friendly', 'formal'];
const LANGS = [['both', 'Auto-detect'], ['ar', 'Arabic'], ['en', 'English'], ['fr', 'French']];


const STEP_LABELS = ['Welcome', 'Your business', 'Connect email', 'You’re ready'];

export default function Onboarding({ company, onDone }) {
  const [step,    setStep]    = useState(1);
  const [saving,  setSaving]  = useState(false);
  const [err,     setErr]     = useState('');
  const [profile, setProfile] = useState({ name: company?.name || '', industry: '', tone: 'professional', default_language: 'both', signature: '' });
  const [preset,  setPreset]  = useState('gmail');
  const [conn,    setConn]    = useState({ imap_host: 'imap.gmail.com', imap_user: '', imap_password: '', imap_port: '993', smtp_host: 'smtp.gmail.com', smtp_user: '', smtp_password: '', smtp_port: '587' });
  const [testing, setTesting] = useState(false);
  const [test,    setTest]    = useState(null);

  const p = EMAIL_PRESETS.find(x => x.key === preset);

  async function saveProfile() {
    setSaving(true); setErr('');
    try { await api('/settings/profile', { method: 'PUT', body: JSON.stringify(profile) }); setStep(3); }
    catch (e) { setErr(e.message); }
    setSaving(false);
  }

  function choose(key) {
    const x = EMAIL_PRESETS.find(e => e.key === key);
    setPreset(key);
    setConn(c => ({ ...c, imap_host: x.imap, smtp_host: x.smtp, imap_port: '993', smtp_port: '587' }));
    setTest(null);
  }

  async function testIMAP() {
    setTesting(true); setTest(null);
    try {
      const d = await api('/settings/test-connection', { method: 'POST', body: JSON.stringify({ imap_host: conn.imap_host, imap_user: conn.imap_user, imap_password: conn.imap_password }) });
      setTest({ ok: d.status === 'ok', msg: d.message });
    } catch (e) { setTest({ ok: false, msg: e.message }); }
    setTesting(false);
  }

  async function saveIMAP() {
    setSaving(true); setErr('');
    try {
      await api('/settings/email-connection', { method: 'PUT', body: JSON.stringify({ ...conn, smtp_user: conn.smtp_user || conn.imap_user, smtp_password: conn.smtp_password || conn.imap_password }) });
      setStep(4);
    } catch (e) { setErr(e.message); }
    setSaving(false);
  }

  async function finish() {
    setSaving(true);
    try { await api('/settings/complete-onboarding', { method: 'POST' }); } catch { /* continue anyway */ }
    onDone();
  }

  const go = (n) => { setErr(''); setStep(n); window.scrollTo({ top: 0 }); };

  return (
    <div className="onboarding">
      <header><Logo /><span>Need help? <b>support@royaa.site</b></span></header>

      <div className="onboard-progress">
        {[1, 2, 3, 4].map(n => (
          <div className={n <= step ? 'active' : ''} key={n}>
            <span>{n < step ? <Icon name="check" size={14} /> : n}</span>
            <small>{STEP_LABELS[n - 1]}</small>
          </div>
        ))}
      </div>

      <main className="onboard-card">
        {step === 1 && <>
          <span className="big-spark"><Icon name="spark" size={28} /></span>
          <span className="kicker">WELCOME TO ROYAA</span>
          <h1>Let’s give you back your time.</h1>
          <p>In the next few minutes, we’ll tailor Royaa to your business and connect your inbox.</p>
          <div className="welcome-items">
            {[['spark', 'Auto-Reply', 'Helpful answers, in seconds.'], ['inbox', 'One calm inbox', 'Email and WhatsApp, together.'], ['book', 'Your knowledge', 'Replies grounded in your documents.']].map(x => (
              <div key={x[1]}><span><Icon name={x[0]} /></span><b>{x[1]}<small>{x[2]}</small></b></div>
            ))}
          </div>
          <button className="btn primary full" onClick={() => go(2)}>Let’s get started <Icon name="arrow" size={17} /></button>
        </>}

        {step === 2 && <>
          <span className="kicker">STEP 2 OF 4</span>
          <h1>Tell us about your business.</h1>
          <p>This helps Royaa write replies that feel like they came from your team.</p>
          <div className="form-grid">
            <Field label="Company name *"><input value={profile.name} onChange={e => setProfile({ ...profile, name: e.target.value })} placeholder="Atlas Studio" /></Field>
            <Field label="Industry"><input value={profile.industry} onChange={e => setProfile({ ...profile, industry: e.target.value })} placeholder="Retail & ecommerce" /></Field>
          </div>
          <div className="field"><span>Reply tone</span>
            <div className="choice-row">
              {TONES.map(t => <button type="button" key={t} className={profile.tone === t ? 'active' : ''} onClick={() => setProfile({ ...profile, tone: t })}>{t[0].toUpperCase() + t.slice(1)}</button>)}
            </div>
          </div>
          <Field label="Reply language">
            <select value={profile.default_language} onChange={e => setProfile({ ...profile, default_language: e.target.value })}>
              {LANGS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
          </Field>
          <Field label="Email signature"><textarea value={profile.signature} onChange={e => setProfile({ ...profile, signature: e.target.value })} placeholder={'Warm regards,\nThe Atlas Studio team'} /></Field>
          <Alert>{err}</Alert>
          <div className="split-actions">
            <button className="btn ghost" onClick={() => go(3)}>Skip for now</button>
            <button className="btn primary" disabled={saving || !profile.name} onClick={saveProfile}>{saving ? 'Saving…' : <>Save & continue <Icon name="arrow" size={17} /></>}</button>
          </div>
        </>}

        {step === 3 && <>
          <span className="kicker">STEP 3 OF 4</span>
          <h1>Connect your inbox.</h1>
          <p>Choose your provider, then use an App Password to connect securely. Your real password is never stored.</p>
          <div className="providers">
            {EMAIL_PRESETS.map(x => <button type="button" key={x.key} className={preset === x.key ? 'active' : ''} onClick={() => choose(x.key)}><span>{x.label[0]}</span>{x.label}</button>)}
          </div>
          <div className="guide">
            <span>1</span>
            <p><b>{p.title}</b><small>{p.path}</small></p>
            {p.url && <a href={p.url} target="_blank" rel="noopener noreferrer">Open guide ↗</a>}
          </div>
          <Field label="Email address"><input type="email" value={conn.imap_user} onChange={e => setConn({ ...conn, imap_user: e.target.value, smtp_user: e.target.value })} placeholder="hello@yourcompany.com" /></Field>
          <Field label="App password"><input type="password" autoComplete="new-password" value={conn.imap_password} onChange={e => setConn({ ...conn, imap_password: e.target.value })} placeholder="•••• •••• •••• ••••" /></Field>
          <details className="advanced" open={preset === 'custom'}>
            <summary>Advanced server settings <span>+</span></summary>
            <div className="form-grid">
              <Field label="IMAP host"><input value={conn.imap_host} onChange={e => setConn({ ...conn, imap_host: e.target.value })} placeholder="imap.yourcompany.com" /></Field>
              <Field label="Port"><input value={conn.imap_port} onChange={e => setConn({ ...conn, imap_port: e.target.value })} /></Field>
              <Field label="SMTP host"><input value={conn.smtp_host} onChange={e => setConn({ ...conn, smtp_host: e.target.value })} placeholder="smtp.yourcompany.com" /></Field>
              <Field label="Port"><input value={conn.smtp_port} onChange={e => setConn({ ...conn, smtp_port: e.target.value })} /></Field>
            </div>
          </details>
          {test?.ok && <div className="connection-success"><Icon name="check" /> {test.msg || 'Connection successful. Your inbox is ready.'}</div>}
          {test && !test.ok && <Alert>{test.msg}</Alert>}
          <Alert>{err}</Alert>
          <div className="split-actions">
            <button className="btn soft" onClick={testIMAP} disabled={testing || !conn.imap_host || !conn.imap_user || !conn.imap_password}>
              {testing ? 'Testing…' : test?.ok ? 'Tested successfully' : 'Test connection'}
            </button>
            <button className="btn primary" disabled={saving || !conn.imap_host || !conn.imap_user} onClick={saveIMAP}>{saving ? 'Saving…' : <>Save & continue <Icon name="arrow" size={17} /></>}</button>
          </div>
          <button className="onboard-back" style={{ marginBottom: 0 }} onClick={() => go(4)}>Skip — I’ll connect email later in Settings</button>
        </>}

        {step === 4 && <>
          <div className="ready-check"><Icon name="check" size={36} /></div>
          <span className="kicker">YOU’RE ALL SET</span>
          <h1>Your calmer inbox starts now.</h1>
          <p>Royaa is ready to help. Here are three good places to begin.</p>
          <div className="next-steps">
            {[['upload', 'Upload your documents', 'Teach Royaa your policies and products.'], ['inbox', 'Check your inbox', 'See new messages and AI drafts.'], ['spark', 'Watch the AI', 'Review confidence and send your first reply.']].map((x, i) => (
              <div key={x[1]}><b>0{i + 1}</b><span><Icon name={x[0]} /></span><p><strong>{x[1]}</strong><small>{x[2]}</small></p></div>
            ))}
          </div>
          <button className="btn primary full" disabled={saving} onClick={finish}>{saving ? 'Setting up…' : <>Go to dashboard <Icon name="arrow" size={17} /></>}</button>
        </>}
      </main>
      {step > 1 && step < 4 && <button className="onboard-back" onClick={() => go(step - 1)}>← Back</button>}
    </div>
  );
}
