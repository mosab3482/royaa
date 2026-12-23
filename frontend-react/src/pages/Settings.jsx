// src/pages/Settings.jsx — workspace settings (Royaa redesign)
import { useEffect, useState } from 'react';
import { api } from '../api';
import { Icon, Field, Alert, Loader, Status } from '../components/ui';
import { EMAIL_PRESETS } from '../lib/shared';

const TONES = ['professional', 'friendly', 'formal'];
const LANGS = [['both', 'Auto-detect'], ['ar', 'Arabic'], ['en', 'English'], ['fr', 'French']];
const MODES = [
  [0,   'Full Auto',  'Sends every reply automatically.'],
  [75,  'Smart Auto', 'Sends confident replies; queues the rest for your review.'],
  [100, 'Review All', 'You approve every message before it is sent.'],
];
const WA_STEPS = [
  'Go to developers.facebook.com → My Apps → Create App → choose Business.',
  'In your app dashboard → Add Product → WhatsApp → Set up.',
  'Open WhatsApp → API Setup to find your Phone Number ID and a temporary token.',
  'For a permanent token: Business Settings → System Users → Add → Generate Token with whatsapp_business_messaging.',
  'Go to WhatsApp → Configuration → Webhook → Edit → set URL to: https://royaa.site/api/whatsapp/webhook and Verify Token to: royaa-webhook-alaa-secret-2005',
  'Subscribe to the messages field → Save.',
  'Paste your Phone Number ID and Access Token below and click Connect.',
];
const SECTIONS = ['Company profile', 'Email connection', 'AI configuration', 'WhatsApp'];

export default function Settings({ showToast, onNav }) {
  const [loaded,    setLoaded]   = useState(false);
  const [section,   setSection]  = useState('Company profile');
  const [profile,   setProfile]  = useState({ name: '', industry: '', tone: 'professional', default_language: 'ar', signature: '' });
  const [ai,        setAi]       = useState({ ai_instructions: '', auto_send_threshold: 80 });
  const [connected, setConnected]= useState(null);
  const [conn,      setConn]     = useState({ imap_host: '', imap_user: '', imap_port: '993', smtp_host: '', smtp_user: '', smtp_port: '587' });
  const [passes,    setPasses]   = useState({ imap: '', smtp: '' });
  const [preset,    setPreset]   = useState('');
  const [saving,    setSaving]   = useState('');
  const [testing,   setTesting]  = useState(false);
  const [testRes,   setTestRes]  = useState(null);
  const [isPaid,    setIsPaid]   = useState(false);
  const [waConnected, setWaConnected] = useState(false);
  const [waDisplay,   setWaDisplay]   = useState('');
  const [waCreds,     setWaCreds]     = useState({ phone_number_id: '', access_token: '', display_number: '' });
  const [waSaving,    setWaSaving]    = useState(false);

  useEffect(() => {
    api('/settings').then(d => {
      setProfile({ name: '', industry: '', tone: 'professional', default_language: 'ar', signature: '', ...(d.profile || {}) });
      const ec = d.email_connection || {};
      setConn({ imap_host: ec.imap_host || '', imap_user: ec.imap_user || '', imap_port: ec.imap_port || '993', smtp_host: ec.smtp_host || '', smtp_user: ec.smtp_user || '', smtp_port: ec.smtp_port || '587' });
      setAi({ ai_instructions: d.ai_config?.ai_instructions || '', auto_send_threshold: d.ai_config?.auto_send_threshold ?? 80 });
      if (ec.imap_host && ec.imap_user) setConnected({ email: ec.imap_user, host: ec.imap_host });
      setWaConnected(!!d.whatsapp?.connected);
      setWaDisplay(d.whatsapp?.display_number || '');
      setIsPaid(!!d.is_paid || !!d.whatsapp?.plan_allowed);
    }).catch(e => showToast('Failed to load settings: ' + e.message, 'error'))
      .finally(() => setLoaded(true));
  }, []);

  function choosePreset(key) {
    const p = EMAIL_PRESETS.find(x => x.key === key);
    setPreset(key);
    setConn(c => ({ ...c, imap_host: p.imap, smtp_host: p.smtp, imap_port: '993', smtp_port: '587' }));
    setTestRes(null);
  }

  async function saveProfile() {
    setSaving('profile');
    try { await api('/settings/profile', { method: 'PUT', body: JSON.stringify(profile) }); showToast('Profile saved!', 'success'); }
    catch (e) { showToast('Failed to save profile: ' + e.message, 'error'); }
    setSaving('');
  }

  async function saveIMAP() {
    setSaving('imap');
    try {
      await api('/settings/email-connection', {
        method: 'PUT',
        body: JSON.stringify({
          imap_host: conn.imap_host, imap_user: conn.imap_user, imap_password: passes.imap || undefined, imap_port: conn.imap_port,
          smtp_host: conn.smtp_host, smtp_user: conn.smtp_user || conn.imap_user, smtp_password: passes.smtp || passes.imap || undefined, smtp_port: conn.smtp_port,
        }),
      });
      showToast('Email connection saved!', 'success');
      setConnected({ email: conn.imap_user, host: conn.imap_host });
      setTestRes(null);
    } catch (e) { showToast('Save failed: ' + e.message, 'error'); }
    setSaving('');
  }

  async function testConn() {
    setTesting(true); setTestRes(null);
    try {
      const d = await api('/settings/test-connection', { method: 'POST', body: JSON.stringify({ imap_host: conn.imap_host, imap_user: conn.imap_user, imap_password: passes.imap }) });
      setTestRes({ ok: d.status === 'ok', msg: d.message });
    } catch (e) { setTestRes({ ok: false, msg: e.message }); }
    setTesting(false);
  }

  async function disconnect() {
    if (!confirm('Disconnect this email account? Royaa will stop reading and replying to it.')) return;
    try {
      await api('/oauth/disconnect', { method: 'DELETE' });
      setConnected(null); setPasses({ imap: '', smtp: '' });
      showToast('Email disconnected.', 'success');
    } catch (e) { showToast('Disconnect failed: ' + e.message, 'error'); }
  }

  async function saveAI() {
    setSaving('ai');
    try { await api('/settings/ai-config', { method: 'PUT', body: JSON.stringify(ai) }); showToast('AI configuration saved!', 'success'); }
    catch (e) { showToast('Save failed: ' + e.message, 'error'); }
    setSaving('');
  }

  async function connectWhatsApp() {
    setWaSaving(true);
    try {
      const res = await api('/whatsapp/connect', { method: 'POST', body: JSON.stringify(waCreds) });
      setWaConnected(true);
      setWaDisplay(res.display_number || waCreds.phone_number_id);
      setWaCreds({ phone_number_id: '', access_token: '', display_number: '' });
      showToast(res.message || 'WhatsApp connected!', 'success');
    } catch (e) { showToast(e.message || 'Connection failed. Please check your credentials.', 'error'); }
    setWaSaving(false);
  }

  async function disconnectWhatsApp() {
    if (!confirm('Disconnect WhatsApp? The AI will stop receiving WhatsApp messages.')) return;
    try {
      await api('/whatsapp/disconnect', { method: 'DELETE' });
      setWaConnected(false); setWaDisplay('');
      showToast('WhatsApp disconnected.', 'success');
    } catch (e) { showToast('Disconnect failed: ' + e.message, 'error'); }
  }

  const activePreset = EMAIL_PRESETS.find(p => p.key === preset);
  const set = (k) => (e) => setProfile({ ...profile, [k]: e.target.value });

  return (
    <main className="page">
      <div className="page-title"><div><h1>Settings</h1><p>Manage your business and Royaa preferences.</p></div></div>
      <div className="settings-layout">
        <aside>
          {SECTIONS.map(x => (
            <button key={x} className={section === x ? 'active' : ''} onClick={() => setSection(x)}>
              {x}{x === 'WhatsApp' && !isPaid && <b>STARTER</b>}
            </button>
          ))}
        </aside>

        <section className="settings-card card">
          {!loaded ? <Loader /> : <>
            {section === 'Company profile' && <>
              <div className="settings-head"><h2>Company profile</h2><p>These details shape how Royaa represents your business.</p></div>
              <Field label="Company name"><input value={profile.name || ''} onChange={set('name')} placeholder="Atlas Studio" /></Field>
              <Field label="Industry" hint="Helps the AI understand your business context."><input value={profile.industry || ''} onChange={set('industry')} placeholder="Retail & ecommerce" /></Field>
              <div className="field"><span>Reply tone</span>
                <div className="choice-row">
                  {TONES.map(t => <button type="button" key={t} className={profile.tone === t ? 'active' : ''} onClick={() => setProfile({ ...profile, tone: t })}>{t[0].toUpperCase() + t.slice(1)}</button>)}
                </div>
              </div>
              <Field label="Default reply language">
                <select value={profile.default_language || 'ar'} onChange={set('default_language')}>{LANGS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
              </Field>
              <Field label="Email signature" hint="Appended at the end of every AI reply."><textarea value={profile.signature || ''} onChange={set('signature')} placeholder={'Warm regards,\nThe Atlas Studio team'} /></Field>
              <button className="btn primary" onClick={saveProfile} disabled={saving === 'profile'}>{saving === 'profile' ? 'Saving…' : 'Save changes'}</button>
            </>}

            {section === 'Email connection' && <>
              <div className="settings-head">
                <h2>Email connection</h2>
                <p>{connected ? 'Your inbox is connected and receiving messages.' : 'Connect with an App Password — Gmail, Outlook, Yahoo, Zoho or company email.'}</p>
              </div>
              {connected ? <>
                <div className="connected">
                  <span className="active-dot" />
                  <p><b>{connected.email}</b><small>{connected.host} · Royaa is monitoring this inbox</small></p>
                  <Status code="active">Connected</Status>
                </div>
                <div className="split-actions">
                  <button className="btn soft" onClick={() => setConnected(null)}>Change email</button>
                  <button className="delete" onClick={disconnect}>Disconnect</button>
                </div>
              </> : <>
                <div className="providers">
                  {EMAIL_PRESETS.map(x => <button type="button" key={x.key} className={preset === x.key ? 'active' : ''} onClick={() => choosePreset(x.key)}><span>{x.label[0]}</span>{x.label}</button>)}
                </div>
                {activePreset && (
                  <div className="guide">
                    <span>1</span>
                    <p><b>{activePreset.title}</b><small>{activePreset.path}</small></p>
                    {activePreset.url && <a href={activePreset.url} target="_blank" rel="noopener noreferrer">Open guide ↗</a>}
                  </div>
                )}
                <Field label="Email address"><input type="email" value={conn.imap_user} onChange={e => setConn({ ...conn, imap_user: e.target.value, smtp_user: e.target.value })} placeholder="support@yourcompany.com" /></Field>
                <Field label="App password" hint="From your email security settings — not your regular account password.">
                  <input type="password" autoComplete="new-password" value={passes.imap} onChange={e => setPasses({ ...passes, imap: e.target.value })} placeholder="•••• •••• •••• ••••" />
                </Field>
                <details className="advanced" open={preset === 'custom'}>
                  <summary>Advanced server settings <span>+</span></summary>
                  <div className="form-grid">
                    <Field label="IMAP host"><input value={conn.imap_host} onChange={e => setConn({ ...conn, imap_host: e.target.value })} placeholder="imap.yourcompany.com" /></Field>
                    <Field label="Port"><input value={conn.imap_port} onChange={e => setConn({ ...conn, imap_port: e.target.value })} /></Field>
                    <Field label="SMTP host"><input value={conn.smtp_host} onChange={e => setConn({ ...conn, smtp_host: e.target.value })} placeholder="smtp.yourcompany.com" /></Field>
                    <Field label="Port"><input value={conn.smtp_port} onChange={e => setConn({ ...conn, smtp_port: e.target.value })} /></Field>
                  </div>
                  <Field label="SMTP password" hint="Leave blank to use the same App Password."><input type="password" value={passes.smtp} onChange={e => setPasses({ ...passes, smtp: e.target.value })} placeholder="Usually leave blank" /></Field>
                </details>
                {testRes?.ok && <div className="connection-success"><Icon name="check" /> {testRes.msg || 'Connection successful.'}</div>}
                {testRes && !testRes.ok && <Alert>{testRes.msg}</Alert>}
                <div className="split-actions">
                  <button className="btn soft" onClick={testConn} disabled={testing || !conn.imap_host || !conn.imap_user || !passes.imap}>{testing ? 'Testing…' : 'Test connection'}</button>
                  <button className="btn primary" onClick={saveIMAP} disabled={saving === 'imap' || !conn.imap_host || !conn.imap_user}>{saving === 'imap' ? 'Saving…' : 'Save connection'}</button>
                </div>
              </>}
            </>}

            {section === 'AI configuration' && <>
              <div className="settings-head"><h2>AI configuration</h2><p>Control how Royaa creates and sends replies.</p></div>
              <Field label={<>Custom instructions <b className="new">NEW</b></>} hint="Tell the AI what to say — or avoid.">
                <textarea className="tall" value={ai.ai_instructions} onChange={e => setAi({ ...ai, ai_instructions: e.target.value })} placeholder="For example: Never offer a discount above 10%…" />
              </Field>
              <div className="field"><span>Auto-reply mode</span>
                <div className="mode-cards">
                  {MODES.map(([t, title, desc]) => (
                    <button type="button" key={t} className={ai.auto_send_threshold === t ? 'active' : ''} onClick={() => setAi({ ...ai, auto_send_threshold: t })}>
                      <i /><b>{title}{t === 75 && <em>RECOMMENDED</em>}</b><small>{desc}</small>
                    </button>
                  ))}
                </div>
              </div>
              <button className="btn primary" onClick={saveAI} disabled={saving === 'ai'}>{saving === 'ai' ? 'Saving…' : 'Save configuration'}</button>
            </>}

            {section === 'WhatsApp' && <>
              <div className="settings-head"><h2>WhatsApp</h2><p>Reply automatically to customers on WhatsApp Business.</p></div>
              {!isPaid ? (
                <div className="upsell">
                  <span><Icon name="whatsapp" size={26} /></span>
                  <h3>WhatsApp AI auto-reply</h3>
                  <p>Automatically reply to your customers on WhatsApp — 24/7, in Arabic, English or French.<br />Available on Starter, Growth and Business plans.</p>
                  <button className="btn primary" onClick={() => onNav('billing')}>Upgrade to unlock <Icon name="arrow" size={15} /></button>
                </div>
              ) : waConnected ? <>
                <div className="connected whatsapp-connect">
                  <span><Icon name="whatsapp" /></span>
                  <p><b>{waDisplay || 'Business number active'}</b><small>Royaa is receiving and replying to WhatsApp messages.</small></p>
                  <Status code="active">Connected</Status>
                </div>
                <div className="split-actions">
                  <button className="btn soft" onClick={() => setWaConnected(false)}>Update credentials</button>
                  <button className="delete" onClick={disconnectWhatsApp}>Disconnect</button>
                </div>
              </> : <>
                <div className="connected whatsapp-connect">
                  <span><Icon name="whatsapp" /></span>
                  <p><b>WhatsApp is included in your plan</b><small>Connect through the Meta Developer Portal in seven guided steps.</small></p>
                </div>
                <details className="advanced" style={{ marginTop: 14 }}>
                  <summary>7-step connection guide <span>+</span></summary>
                  <div className="guide-steps" style={{ paddingTop: 12 }}>
                    {WA_STEPS.map((t, i) => <div key={i}><span>{i + 1}</span>{t}</div>)}
                    <a className="guide-link" href="https://developers.facebook.com" target="_blank" rel="noopener noreferrer"><Icon name="external" size={13} /> Open Meta Developer Portal</a>
                  </div>
                </details>
                <Field label="Phone Number ID" hint="Meta → WhatsApp → API Setup. Looks like 123456789012345.">
                  <input value={waCreds.phone_number_id} onChange={e => setWaCreds({ ...waCreds, phone_number_id: e.target.value })} placeholder="Enter your Phone Number ID" />
                </Field>
                <Field label="Access Token" hint="Permanent system-user token from Meta Business Settings (starts with EAA…).">
                  <input type="password" autoComplete="new-password" value={waCreds.access_token} onChange={e => setWaCreds({ ...waCreds, access_token: e.target.value })} placeholder="Enter your permanent token" />
                </Field>
                <button className="btn primary" onClick={connectWhatsApp} disabled={waSaving || !waCreds.phone_number_id.trim() || !waCreds.access_token.trim()}>
                  {waSaving ? 'Connecting…' : 'Connect WhatsApp'}
                </button>
              </>}
            </>}
          </>}
        </section>
      </div>
    </main>
  );
}
