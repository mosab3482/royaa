// src/pages/Settings.jsx
import { useEffect, useState } from 'react';
import { api } from '../api';

/* ─── Provider presets ─────────────────────────────────────────── */
// Inline SVG logos — no external dependency
const LOGOS = {
  gmail:   `https://www.gstatic.com/images/branding/product/1x/gmail_2020q4_32dp.png`,
  outlook: `data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 48 48'><rect width='48' height='48' rx='6' fill='%230078D4'/><path fill='%23fff' d='M28 12h10v24H28z'/><path fill='%2350D9FF' d='M28 12h10v12H28z'/><rect x='30' y='26' width='6' height='2' fill='%23fff'/><rect x='30' y='30' width='6' height='2' fill='%23fff'/><ellipse cx='17' cy='24' rx='9' ry='11' fill='%23fff'/><ellipse cx='17' cy='24' rx='6' ry='8' fill='%230078D4'/></svg>`,
  yahoo:   `data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 48 48'><rect width='48' height='48' rx='6' fill='%236001D2'/><text x='50%25' y='55%25' dominant-baseline='middle' text-anchor='middle' fill='white' font-size='22' font-weight='bold' font-family='Arial'>Y!</text></svg>`,
  zoho:    `data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 48 48'><rect width='48' height='48' rx='6' fill='%23E42527'/><text x='50%25' y='56%25' dominant-baseline='middle' text-anchor='middle' fill='white' font-size='14' font-weight='bold' font-family='Arial'>ZOHO</text></svg>`,
};

const EMAIL_PRESETS = [
  {
    key: 'gmail',
    label: 'Gmail',
    logo: LOGOS.gmail,
    imap: 'imap.gmail.com',   smtp: 'smtp.gmail.com',
    iport: '993',             sport: '587',
    appPasswordUrl: 'https://myaccount.google.com/apppasswords',
    steps: [
      'Open your Google Account → Security → 2-Step Verification (enable it first)',
      'Go to: myaccount.google.com/apppasswords',
      'Select "Mail" and "Windows/Mac Computer"',
      'Copy the 16-character password and paste it below',
    ],
    note: '2-Step Verification must be enabled before the App Password option appears.',
  },
  {
    key: 'outlook',
    label: 'Outlook',
    logo: LOGOS.outlook,
    imap: 'outlook.office365.com', smtp: 'smtp.office365.com',
    iport: '993',                  sport: '587',
    appPasswordUrl: 'https://account.live.com/proofs/AppPassword',
    steps: [
      'Sign in to account.microsoft.com → Security',
      'Enable Two-step verification if not already active',
      'Go to: account.live.com/proofs/AppPassword',
      'Create a new app password and enter it below',
    ],
    note: 'For work accounts (Microsoft 365), contact your IT admin to enable IMAP.',
  },
  {
    key: 'yahoo',
    label: 'Yahoo Mail',
    logo: LOGOS.yahoo,
    imap: 'imap.mail.yahoo.com', smtp: 'smtp.mail.yahoo.com',
    iport: '993',               sport: '587',
    appPasswordUrl: 'https://login.yahoo.com/account/security',
    steps: [
      'Open login.yahoo.com/account/security',
      'Enable Two-step verification',
      'Click "Generate app password"',
      'Paste the generated password below',
    ],
    note: 'Make sure IMAP is also enabled in Yahoo Mail settings.',
  },
  {
    key: 'zoho',
    label: 'Zoho Mail',
    logo: LOGOS.zoho,
    imap: 'imap.zoho.com', smtp: 'smtp.zoho.com',
    iport: '993',          sport: '587',
    appPasswordUrl: 'https://accounts.zoho.com/home#security/app-specific-password',
    steps: [
      'Open accounts.zoho.com → Security',
      'Enable Two-Factor Authentication',
      'Go to "App-Specific Passwords" and create a password',
      'Enable IMAP in Zoho Mail → Settings → Mail Accounts',
    ],
    note: 'Zoho requires IMAP to be manually enabled from the mail settings.',
  },
  {
    key: 'custom',
    label: 'Custom / Corporate',
    logo: null,
    imap: '', smtp: '',
    iport: '993', sport: '587',
    appPasswordUrl: null,
    steps: [
      'Get your IMAP/SMTP details from your hosting provider or IT team',
      'IMAP is usually: mail.yourcompany.com or imap.yourcompany.com',
      'SMTP is usually: mail.yourcompany.com or smtp.yourcompany.com',
      'Use your account password or an App Password if available',
    ],
    note: 'Most cPanel and DirectAdmin servers support IMAP on port 993.',
  },
];

const TONES = ['professional', 'friendly', 'formal'];
const LANGS = [
  { value: 'ar',   label: '🇸🇦 Arabic' },
  { value: 'en',   label: '🇬🇧 English' },
  { value: 'fr',   label: '🇫🇷 French' },
  { value: 'both', label: '🌐 Auto-detect' },
];

/* ─── Small field wrapper ──────────────────────────────────────── */
const F = ({ label, hint, children }) => (
  <div className="form-group">
    <label>{label}</label>
    {children}
    {hint && <div style={{ fontSize: '.75rem', color: '#475569', marginTop: '.3rem' }}>{hint}</div>}
  </div>
);

export default function Settings({ showToast, onNav }) {
  const [profile,   setProfile]  = useState({ name: '', industry: '', tone: 'professional', default_language: 'ar', signature: '' });
  const [ai,        setAi]       = useState({ ai_instructions: '', auto_send_threshold: 80 });
  const [connected, setConnected]= useState(null);       // { email, provider } if connected via IMAP
  const [emailConn, setEmailConn]= useState({ imap_host: '', imap_user: '', imap_port: '993', smtp_host: '', smtp_user: '', smtp_port: '587' });
  const [passes,    setPasses]   = useState({ imap: '', smtp: '' });
  const [preset,    setPreset]   = useState('');
  const [saving,    setSaving]   = useState('');
  const [testing,   setTesting]  = useState(false);
  const [testRes,   setTestRes]  = useState(null);
  const [showGuide, setShowGuide]= useState(false);
  const [plan,      setPlan]     = useState('free');  // current plan
  const [isPaid,    setIsPaid]   = useState(false);   // true for starter/growth/business

  // WhatsApp state
  const [waConnected,  setWaConnected]  = useState(false);
  const [waDisplay,    setWaDisplay]    = useState('');
  const [waCreds,      setWaCreds]      = useState({ phone_number_id: '', access_token: '', display_number: '' });
  const [showWaGuide,  setShowWaGuide]  = useState(false);
  const [waSaving,     setWaSaving]     = useState(false);

  useEffect(() => {
    api('/settings').then(d => {
      setProfile(d.profile || {});
      const ec = d.email_connection || {};
      setEmailConn({
        imap_host: ec.imap_host || '', imap_user: ec.imap_user || '',
        imap_port: ec.imap_port || '993',
        smtp_host: ec.smtp_host || '', smtp_user: ec.smtp_user || '',
        smtp_port: ec.smtp_port || '587',
      });
      setAi({ ai_instructions: d.ai_config?.ai_instructions || '', auto_send_threshold: d.ai_config?.auto_send_threshold || 80 });
      if (ec.imap_host && ec.imap_user) {
        setConnected({ email: ec.imap_user, host: ec.imap_host });
      }
      // Load WhatsApp status
      const wa = d.whatsapp || {};
      setWaConnected(wa.connected || false);
      setWaDisplay(wa.display_number || '');
      // Load plan & paid status
      if (d.plan)     setPlan(d.plan);
      if (d.is_paid !== undefined) setIsPaid(d.is_paid);
      // Also check whatsapp.plan_allowed as fallback
      if (!d.is_paid && d.whatsapp?.plan_allowed) setIsPaid(true);
    }).catch(() => {});
  }, []);

  function applyPreset(key) {
    setPreset(key);
    const p = EMAIL_PRESETS.find(x => x.key === key);
    if (!p) return;
    setEmailConn(c => ({ ...c, imap_host: p.imap, smtp_host: p.smtp, imap_port: p.iport, smtp_port: p.sport }));
    setShowGuide(true);
    setTestRes(null);
  }

  async function saveProfile() {
    setSaving('profile');
    try { await api('/settings/profile', { method: 'PUT', body: JSON.stringify(profile) }); showToast('Profile saved!', 'success'); }
    catch { showToast('Failed to save profile.', 'error'); }
    setSaving('');
  }

  async function saveIMAP() {
    setSaving('imap');
    try {
      await api('/settings/email-connection', {
        method: 'PUT',
        body: JSON.stringify({
          imap_host: emailConn.imap_host,
          imap_user: emailConn.imap_user,
          imap_password: passes.imap || undefined,
          imap_port: emailConn.imap_port,
          smtp_host: emailConn.smtp_host,
          smtp_user: emailConn.smtp_user || emailConn.imap_user,
          smtp_password: passes.smtp || passes.imap || undefined,
          smtp_port: emailConn.smtp_port,
        }),
      });
      showToast('✅ Email connection saved!', 'success');
      setConnected({ email: emailConn.imap_user, host: emailConn.imap_host });
      setTestRes(null);
    } catch (e) { showToast('Save failed: ' + e.message, 'error'); }
    setSaving('');
  }

  async function testConn() {
    setTesting(true); setTestRes(null);
    try {
      const d = await api('/settings/test-connection', {
        method: 'POST',
        body: JSON.stringify({ imap_host: emailConn.imap_host, imap_user: emailConn.imap_user, imap_password: passes.imap }),
      });
      setTestRes({ ok: d.status === 'ok', msg: d.message });
      showToast(d.message, d.status === 'ok' ? 'success' : 'error');
    } catch (e) { setTestRes({ ok: false, msg: e.message }); showToast('Test failed: ' + e.message, 'error'); }
    setTesting(false);
  }

  async function disconnect() {
    if (!confirm('Disconnect email account?')) return;
    await api('/oauth/disconnect', { method: 'DELETE' });
    setConnected(null);
    setPasses({ imap: '', smtp: '' });
    showToast('Email disconnected.', 'success');
  }

  async function saveAI() {
    setSaving('ai');
    try { await api('/settings/ai-config', { method: 'PUT', body: JSON.stringify(ai) }); showToast('AI config saved!', 'success'); }
    catch { showToast('Save failed.', 'error'); }
    setSaving('');
  }

  async function connectWhatsApp() {
    if (!waCreds.phone_number_id.trim() || !waCreds.access_token.trim()) {
      showToast('Please enter both Phone Number ID and Access Token.', 'error'); return;
    }
    setWaSaving(true);
    try {
      await api('/whatsapp/connect', { method: 'POST', body: JSON.stringify(waCreds) });
      setWaConnected(true);
      setWaDisplay(waCreds.display_number || waCreds.phone_number_id);
      setWaCreds({ phone_number_id: '', access_token: '', display_number: '' });
      showToast('WhatsApp connected! ✅', 'success');
    } catch (e) { showToast('Connection failed: ' + e.message, 'error'); }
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

  return (
    <div className="page-content">
      <h2 className="page-title">Settings</h2>
      <div className="grid-2">

        {/* ── Company Profile ── */}
        <div className="card">
          <h3 style={{ marginBottom: '1rem' }}>🏢 Company Profile</h3>
          <p style={{ fontSize: '.82rem', color: 'var(--sub)', marginBottom: '1.2rem' }}>
            The AI uses this information to represent your brand in every reply.
          </p>
          <F label="Company Name"><input className="form-control" value={profile.name || ''} onChange={e => setProfile({ ...profile, name: e.target.value })} placeholder="e.g. Acme Solutions" /></F>
          <F label="Industry" hint="Helps the AI understand your business context.">
            <input className="form-control" value={profile.industry || ''} onChange={e => setProfile({ ...profile, industry: e.target.value })} placeholder="E-commerce, Healthcare, SaaS…" />
          </F>
          <F label="Reply Tone">
            <select className="form-control" value={profile.tone || 'professional'} onChange={e => setProfile({ ...profile, tone: e.target.value })}>
              {TONES.map(t => <option key={t} value={t}>{t.charAt(0).toUpperCase() + t.slice(1)}</option>)}
            </select>
          </F>
          <F label="Default Reply Language">
            <select className="form-control" value={profile.default_language || 'ar'} onChange={e => setProfile({ ...profile, default_language: e.target.value })}>
              {LANGS.map(l => <option key={l.value} value={l.value}>{l.label}</option>)}
            </select>
          </F>
          <F label="Email Signature" hint="Appended at the end of every AI reply.">
            <textarea className="form-control" rows={3} value={profile.signature || ''} onChange={e => setProfile({ ...profile, signature: e.target.value })} placeholder={'Best regards,\nYour Name — Acme Solutions\nsupport@acme.com'} />
          </F>
          <F label="💬 WhatsApp Number" hint="Include country code, e.g. +966501234567. Enables a WhatsApp reply button in your inbox.">
            <input className="form-control" type="tel" value={profile.whatsapp_number || ''} onChange={e => setProfile({ ...profile, whatsapp_number: e.target.value })} placeholder="+966501234567" />
          </F>
          <button className="btn btn-primary" onClick={saveProfile} disabled={saving === 'profile'}>
            {saving === 'profile' ? '⏳ Saving…' : 'Save Profile'}
          </button>
        </div>

        <div>
          {/* ── Email Connection (App Password) ── */}
          <div className="card" style={{ marginBottom: '1.5rem', padding: 0, overflow: 'hidden' }}>

            {/* — Card header with gradient strip — */}
            <div style={{
              background: 'linear-gradient(135deg, rgba(124,58,237,.25) 0%, rgba(79,70,229,.15) 100%)',
              borderBottom: '1px solid rgba(124,58,237,.2)',
              padding: '1.2rem 1.5rem',
              display: 'flex', justifyContent: 'space-between', alignItems: 'center',
            }}>
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '.55rem', marginBottom: '.2rem' }}>
                  <div style={{ width: 32, height: 32, borderRadius: 9, background: 'linear-gradient(135deg,#7C3AED,#4F46E5)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '1rem' }}>📧</div>
                  <h3 style={{ margin: 0, fontSize: '1rem', fontWeight: 800, color: '#F1F5F9' }}>Email Connection</h3>
                </div>
                <p style={{ fontSize: '.76rem', color: '#64748B', margin: 0, paddingLeft: '2.4rem' }}>Connect via App Password — Gmail, Outlook, Yahoo, Zoho, or corporate email.</p>
              </div>
              {connected && (
                <span style={{ display: 'flex', alignItems: 'center', gap: '.35rem', fontSize: '.73rem', fontWeight: 700, color: '#34D399', background: 'rgba(16,185,129,.12)', padding: '.3rem .85rem', borderRadius: 20, border: '1px solid rgba(16,185,129,.25)', whiteSpace: 'nowrap' }}>
                  <span style={{ width: 7, height: 7, borderRadius: '50%', background: '#34D399', boxShadow: '0 0 6px #34D399' }} />
                  Live
                </span>
              )}
            </div>

            <div style={{ padding: '1.4rem 1.5rem' }}>
              {/* ── Already connected ── */}
              {connected ? (
                <div>
                  <div style={{ background: 'rgba(16,185,129,.06)', border: '1px solid rgba(16,185,129,.18)', borderRadius: 14, padding: '1rem 1.25rem', marginBottom: '1rem', display: 'flex', alignItems: 'center', gap: '1rem' }}>
                    <div style={{ width: 44, height: 44, minWidth: 44, borderRadius: 12, background: 'rgba(16,185,129,.12)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '1.3rem' }}>📬</div>
                    <div>
                      <div style={{ fontWeight: 700, color: '#34D399', fontSize: '.82rem', marginBottom: '.2rem', textTransform: 'uppercase', letterSpacing: '.05em' }}>Active Inbox</div>
                      <div style={{ fontSize: '.92rem', color: '#E2E8F0', fontWeight: 600 }}>{connected.email}</div>
                      <div style={{ fontSize: '.73rem', color: '#475569', marginTop: '.15rem' }}>{connected.host} · Royaa is monitoring this inbox</div>
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: '.6rem', flexWrap: 'wrap' }}>
                    <button className="btn btn-outline" style={{ fontSize: '.84rem' }} onClick={() => setConnected(null)}>✏️ Change Email</button>
                    <button className="btn btn-outline" style={{ color: '#F87171', borderColor: 'rgba(248,113,113,.35)', fontSize: '.84rem' }} onClick={disconnect}>✕ Disconnect</button>
                  </div>
                </div>
              ) : (
                <div>
                  {/* App Password info banner */}
                  <div style={{ display: 'flex', gap: '.75rem', alignItems: 'flex-start', background: 'rgba(99,102,241,.07)', border: '1px solid rgba(99,102,241,.2)', borderRadius: 12, padding: '.9rem 1rem', marginBottom: '1.3rem' }}>
                    <span style={{ fontSize: '1.2rem', lineHeight: 1 }}>🔐</span>
                    <p style={{ margin: 0, fontSize: '.8rem', color: '#A5B4FC', lineHeight: 1.7 }}>
                      <strong>App Password</strong> is a special password from your email security settings — different from your main password. Your real password is never stored.
                    </p>
                  </div>

                  {/* ── Provider cards ── */}
                  <div style={{ marginBottom: '1.2rem' }}>
                    <label style={{ display: 'block', fontSize: '.75rem', fontWeight: 700, color: '#64748B', textTransform: 'uppercase', letterSpacing: '.06em', marginBottom: '.65rem' }}>Select your email provider</label>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(110px, 1fr))', gap: '.5rem' }}>
                      {EMAIL_PRESETS.map(p => {
                        const active = preset === p.key;
                        return (
                          <button key={p.key} onClick={() => applyPreset(p.key)} style={{
                            padding: '.75rem .5rem .6rem',
                            borderRadius: 12,
                            border: `1.5px solid ${active ? '#7C3AED' : 'rgba(255,255,255,.07)'}`,
                            background: active ? 'linear-gradient(135deg,rgba(124,58,237,.22),rgba(79,70,229,.14))' : 'rgba(255,255,255,.03)',
                            color: active ? '#C4B5FD' : '#64748B',
                            fontWeight: 700,
                            fontSize: '.78rem',
                            cursor: 'pointer',
                            transition: 'all .18s',
                            textAlign: 'center',
                            boxShadow: active ? '0 0 0 3px rgba(124,58,237,.15)' : 'none',
                            display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '.35rem',
                          }}>
                            {p.logo
                              ? <img src={p.logo} alt={p.label} style={{ width: 34, height: 34, borderRadius: 8, objectFit: 'contain', background: '#fff', padding: 2 }} />
                              : <span style={{ width: 34, height: 34, borderRadius: 8, background: 'rgba(99,102,241,.15)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '1.2rem' }}>🏢</span>
                            }
                            <span style={{ lineHeight: 1.2 }}>{p.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* ── Step-by-step guide ── */}
                  {showGuide && activePreset && (
                    <div style={{ borderRadius: 12, overflow: 'hidden', marginBottom: '1.2rem', border: '1px solid rgba(251,191,36,.2)' }}>
                      {/* Guide header */}
                      <div style={{ background: 'linear-gradient(135deg,rgba(251,191,36,.12),rgba(245,158,11,.07))', padding: '.75rem 1rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <span style={{ display: 'flex', alignItems: 'center', gap: '.45rem', fontWeight: 700, color: '#FCD34D', fontSize: '.82rem' }}>
                          <span style={{ fontSize: '1rem' }}>📋</span>
                          How to get an App Password — <strong>{activePreset.label}</strong>
                        </span>
                        <button onClick={() => setShowGuide(false)} style={{ background: 'rgba(255,255,255,.06)', border: '1px solid rgba(255,255,255,.1)', color: '#94A3B8', cursor: 'pointer', borderRadius: 6, width: 24, height: 24, fontSize: '.8rem', display: 'flex', alignItems: 'center', justifyContent: 'center', lineHeight: 1 }}>✕</button>
                      </div>
                      {/* Steps */}
                      <div style={{ padding: '.9rem 1rem', background: 'rgba(251,191,36,.03)' }}>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '.55rem' }}>
                          {activePreset.steps.map((step, i) => (
                            <div key={i} style={{ display: 'flex', gap: '.7rem', alignItems: 'flex-start' }}>
                              <span style={{ minWidth: 22, height: 22, borderRadius: '50%', background: 'rgba(251,191,36,.15)', border: '1px solid rgba(251,191,36,.3)', color: '#FCD34D', fontSize: '.7rem', fontWeight: 800, display: 'flex', alignItems: 'center', justifyContent: 'center', marginTop: '.05rem' }}>{i + 1}</span>
                              <span style={{ fontSize: '.81rem', color: '#94A3B8', lineHeight: 1.65 }}>{step}</span>
                            </div>
                          ))}
                        </div>
                        {activePreset.note && (
                          <div style={{ marginTop: '.75rem', padding: '.5rem .75rem', background: 'rgba(100,116,139,.08)', borderRadius: 8, fontSize: '.75rem', color: '#64748B', fontStyle: 'italic', borderLeft: '3px solid rgba(100,116,139,.3)' }}>
                            💡 {activePreset.note}
                          </div>
                        )}
                        {activePreset.appPasswordUrl && (
                          <a href={activePreset.appPasswordUrl} target="_blank" rel="noopener noreferrer"
                            style={{ display: 'inline-flex', alignItems: 'center', gap: '.4rem', marginTop: '.8rem', background: 'rgba(251,191,36,.1)', border: '1px solid rgba(251,191,36,.3)', borderRadius: 8, padding: '.45rem 1rem', fontSize: '.78rem', fontWeight: 700, color: '#FCD34D', textDecoration: 'none', transition: 'background .15s' }}
                          >
                            🔗 Open App Password page ↗
                          </a>
                        )}
                      </div>
                    </div>
                  )}

                  {/* ── Fields ── */}
                  <F label="Your email address">
                    <input className="form-control" type="email" value={emailConn.imap_user}
                      onChange={e => setEmailConn({ ...emailConn, imap_user: e.target.value, smtp_user: e.target.value })}
                      placeholder="support@yourcompany.com" />
                  </F>
                  <F label="App Password" hint="The password from your email security settings — not your regular account password.">
                    <input className="form-control" type="password" value={passes.imap}
                      onChange={e => setPasses({ ...passes, imap: e.target.value })}
                      placeholder="Paste your App Password here…" autoComplete="new-password" />
                  </F>

                  {/* Advanced settings */}
                  <details style={{ marginBottom: '.9rem' }}>
                    <summary style={{ cursor: 'pointer', fontSize: '.78rem', color: '#475569', userSelect: 'none', padding: '.4rem .6rem', background: 'rgba(255,255,255,.03)', borderRadius: 8, border: '1px solid rgba(255,255,255,.06)' }}>
                      ⚙️ Advanced server settings <span style={{ color: '#334155', fontWeight: 400 }}>(auto-filled when you pick a provider)</span>
                    </summary>
                    <div style={{ marginTop: '.75rem', padding: '.9rem', background: 'rgba(255,255,255,.02)', borderRadius: 10, border: '1px solid rgba(255,255,255,.05)' }}>
                      <div style={{ display: 'grid', gridTemplateColumns: '3fr 1fr', gap: '.5rem' }}>
                        <F label="IMAP Host (incoming)"><input className="form-control" value={emailConn.imap_host} onChange={e => setEmailConn({ ...emailConn, imap_host: e.target.value })} placeholder="imap.yourcompany.com" /></F>
                        <F label="Port"><input className="form-control" value={emailConn.imap_port} onChange={e => setEmailConn({ ...emailConn, imap_port: e.target.value })} /></F>
                      </div>
                      <div style={{ display: 'grid', gridTemplateColumns: '3fr 1fr', gap: '.5rem' }}>
                        <F label="SMTP Host (outgoing)"><input className="form-control" value={emailConn.smtp_host} onChange={e => setEmailConn({ ...emailConn, smtp_host: e.target.value })} placeholder="smtp.yourcompany.com" /></F>
                        <F label="Port"><input className="form-control" value={emailConn.smtp_port} onChange={e => setEmailConn({ ...emailConn, smtp_port: e.target.value })} /></F>
                      </div>
                      <F label="SMTP Password" hint="Leave blank to use the same App Password.">
                        <input className="form-control" type="password" value={passes.smtp} onChange={e => setPasses({ ...passes, smtp: e.target.value })} placeholder="Usually leave blank" />
                      </F>
                    </div>
                  </details>

                  {/* Test result */}
                  {testRes && (
                    <div style={{ padding: '.7rem 1rem', background: testRes.ok ? 'rgba(16,185,129,.08)' : 'rgba(239,68,68,.08)', border: `1px solid ${testRes.ok ? 'rgba(16,185,129,.25)' : 'rgba(239,68,68,.25)'}`, borderRadius: 10, fontSize: '.82rem', color: testRes.ok ? '#6EE7B7' : '#FCA5A5', marginBottom: '.8rem', display: 'flex', alignItems: 'center', gap: '.5rem' }}>
                      {testRes.ok ? '✅' : '❌'} {testRes.msg}
                    </div>
                  )}

                  {/* Action buttons */}
                  <div style={{ display: 'flex', gap: '.65rem', flexWrap: 'wrap' }}>
                    <button className="btn btn-outline" onClick={testConn} disabled={testing || !emailConn.imap_host || !emailConn.imap_user || !passes.imap} style={{ flex: 1, minWidth: 140 }}>
                      {testing ? '⏳ Testing…' : '🔌 Test Connection'}
                    </button>
                    <button className="btn btn-primary" onClick={saveIMAP} disabled={saving === 'imap' || !emailConn.imap_host || !emailConn.imap_user} style={{ flex: 2, minWidth: 160 }}>
                      {saving === 'imap' ? '⏳ Saving…' : '💾 Save Connection'}
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* ── AI Config ── */}
          <div className="card">
            <h3 style={{ marginBottom: '.5rem' }}>🤖 AI Configuration</h3>
            <p style={{ fontSize: '.82rem', color: 'var(--sub)', marginBottom: '1.2rem' }}>
              Fine-tune how the AI behaves when replying to customers.
            </p>
            <F label="Custom Instructions" hint="Tell the AI what to say — or avoid. E.g. 'Always mention our 30-day return policy.'">
              <textarea className="form-control" rows={4} value={ai.ai_instructions} onChange={e => setAi({ ...ai, ai_instructions: e.target.value })} placeholder="e.g. Always greet customers by name. Never promise refunds without manager approval. Mention free shipping on orders over $50." />
            </F>

            {/* ── Auto-Reply Mode selector ── */}
            <div className="form-group">
              <label>Auto-Reply Mode</label>
              <p style={{ fontSize: '.78rem', color: 'var(--sub)', marginBottom: '.85rem', marginTop: '.15rem' }}>
                Control when the AI sends replies automatically vs. waiting for your approval.
              </p>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '.6rem' }}>
                {[
                  {
                    threshold: 0,
                    icon: '🤖',
                    title: 'Full Auto',
                    badge: null,
                    desc: 'AI sends all replies automatically without your review. Best when you fully trust the AI.',
                    color: '#10B981',
                    bg: 'rgba(16,185,129,.08)',
                    border: 'rgba(16,185,129,.25)',
                  },
                  {
                    threshold: 75,
                    icon: '⚡',
                    title: 'Smart Auto',
                    badge: 'Recommended',
                    desc: 'AI sends confident replies automatically and flags uncertain ones for your review.',
                    color: '#6366F1',
                    bg: 'rgba(99,102,241,.08)',
                    border: 'rgba(99,102,241,.25)',
                  },
                  {
                    threshold: 100,
                    icon: '👁️',
                    title: 'Review All',
                    badge: null,
                    desc: 'Every AI reply goes to your Inbox first. You approve before anything is sent.',
                    color: '#F59E0B',
                    bg: 'rgba(245,158,11,.08)',
                    border: 'rgba(245,158,11,.25)',
                  },
                ].map(mode => {
                  const isActive = ai.auto_send_threshold === mode.threshold;
                  return (
                    <button
                      key={mode.threshold}
                      onClick={() => setAi({ ...ai, auto_send_threshold: mode.threshold })}
                      style={{
                        display: 'flex', alignItems: 'flex-start', gap: '1rem',
                        padding: '1rem 1.1rem',
                        borderRadius: 12,
                        border: `2px solid ${isActive ? mode.color : 'var(--border)'}`,
                        background: isActive ? mode.bg : 'transparent',
                        cursor: 'pointer', textAlign: 'left',
                        transition: 'all .18s',
                        width: '100%',
                      }}
                    >
                      <div style={{
                        width: 40, height: 40, minWidth: 40, borderRadius: 10,
                        background: isActive ? mode.bg : 'rgba(255,255,255,.04)',
                        border: `1.5px solid ${isActive ? mode.border : 'var(--border)'}`,
                        display: 'flex', alignItems: 'center', justifyContent: 'center',
                        fontSize: '1.2rem', transition: 'all .18s',
                      }}>
                        {mode.icon}
                      </div>
                      <div style={{ flex: 1 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '.5rem', marginBottom: '.25rem' }}>
                          <span style={{ fontWeight: 700, fontSize: '.9rem', color: isActive ? mode.color : 'var(--text)' }}>
                            {mode.title}
                          </span>
                          {mode.badge && (
                            <span style={{ fontSize: '.65rem', fontWeight: 700, background: 'rgba(99,102,241,.18)', color: '#818CF8', padding: '2px 7px', borderRadius: 20, letterSpacing: '.03em' }}>
                              {mode.badge}
                            </span>
                          )}
                          {isActive && (
                            <span style={{ marginLeft: 'auto', fontSize: '.72rem', fontWeight: 700, color: mode.color }}>
                              ✓ Active
                            </span>
                          )}
                        </div>
                        <div style={{ fontSize: '.8rem', color: 'var(--sub)', lineHeight: 1.55 }}>
                          {mode.desc}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            <button className="btn btn-primary" style={{ marginTop: '.5rem' }} onClick={saveAI} disabled={saving === 'ai'}>
              {saving === 'ai' ? '⏳ Saving…' : 'Save AI Config'}
            </button>
          </div>
          {/* ── WhatsApp Connection ── */}
          <div className="card" style={{ marginTop: '1.5rem', padding: 0, overflow: 'hidden' }}>
            {/* Header */}
            <div style={{ background: 'linear-gradient(135deg, rgba(37,211,102,.2) 0%, rgba(18,140,126,.12) 100%)', borderBottom: '1px solid rgba(37,211,102,.25)', padding: '1.2rem 1.5rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '.55rem', marginBottom: '.2rem' }}>
                  <div style={{ width: 32, height: 32, borderRadius: 9, background: '#25D366', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '1.1rem' }}>💬</div>
                  <h3 style={{ margin: 0, fontSize: '1rem', fontWeight: 800, color: '#F1F5F9' }}>WhatsApp AI Auto-Reply</h3>
                </div>
                <p style={{ fontSize: '.76rem', color: '#64748B', margin: 0, paddingLeft: '2.4rem' }}>Connect via Meta WhatsApp Business API — Starter, Growth &amp; Business plans.</p>
              </div>
              {waConnected && (
                <span style={{ display: 'flex', alignItems: 'center', gap: '.35rem', fontSize: '.73rem', fontWeight: 700, color: '#34D399', background: 'rgba(16,185,129,.12)', padding: '.3rem .85rem', borderRadius: 20, border: '1px solid rgba(16,185,129,.25)', whiteSpace: 'nowrap' }}>
                  <span style={{ width: 7, height: 7, borderRadius: '50%', background: '#34D399', boxShadow: '0 0 6px #34D399' }} />
                  Live
                </span>
              )}
            </div>

            <div style={{ padding: '1.4rem 1.5rem' }}>
              {/* UPSELL — only shown when NOT on a paid plan */}
              {!isPaid ? (
                <div style={{ textAlign: 'center', padding: '1.5rem 1rem' }}>
                  <div style={{ fontSize: '2.5rem', marginBottom: '.8rem' }}>🔒</div>
                  <div style={{ fontWeight: 700, fontSize: '1rem', color: 'var(--text)', marginBottom: '.4rem' }}>WhatsApp AI Auto-Reply</div>
                  <div style={{ fontSize: '.84rem', color: 'var(--sub)', lineHeight: 1.7, marginBottom: '1.2rem' }}>
                    Automatically reply to your customers on WhatsApp — 24/7, in any language.
                    <br />Available on <strong>Starter</strong>, <strong>Growth</strong>, and <strong>Business</strong> plans.
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '.6rem', justifyContent: 'center', marginBottom: '1.2rem' }}>
                    {['⚡ 24/7 Auto-replies', '🌍 Arabic + English + French', '📊 Message analytics', '🤖 AI-powered responses'].map(f => (
                      <span key={f} style={{ background: 'rgba(37,211,102,.08)', border: '1px solid rgba(37,211,102,.2)', borderRadius: 20, padding: '.3rem .8rem', fontSize: '.78rem', color: '#34D399', fontWeight: 600 }}>{f}</span>
                    ))}
                  </div>
                  <button onClick={() => onNav('billing')} style={{ display: 'inline-block', background: 'linear-gradient(135deg, #25D366, #128C7E)', color: '#fff', fontWeight: 700, padding: '.75rem 1.8rem', borderRadius: 10, fontSize: '.9rem', boxShadow: '0 4px 16px rgba(37,211,102,.3)', border: 'none', cursor: 'pointer' }}>
                    🚀 Upgrade to Unlock WhatsApp AI
                  </button>
                  <div style={{ fontSize: '.75rem', color: 'var(--sub)', marginTop: '.7rem' }}>Starting at $19/month · Cancel anytime</div>
                </div>
              ) : waConnected ? (
                <div>
                  <div style={{ background: 'rgba(37,211,102,.06)', border: '1px solid rgba(37,211,102,.18)', borderRadius: 14, padding: '1rem 1.25rem', marginBottom: '1rem', display: 'flex', alignItems: 'center', gap: '1rem' }}>
                    <div style={{ width: 44, height: 44, minWidth: 44, borderRadius: 12, background: '#25D366', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '1.4rem' }}>💬</div>
                    <div>
                      <div style={{ fontWeight: 700, color: '#34D399', fontSize: '.82rem', marginBottom: '.2rem', textTransform: 'uppercase', letterSpacing: '.05em' }}>WhatsApp Connected</div>
                      <div style={{ fontSize: '.92rem', color: '#E2E8F0', fontWeight: 600 }}>{waDisplay || 'Business Number Active'}</div>
                      <div style={{ fontSize: '.73rem', color: '#475569', marginTop: '.15rem' }}>Royaa is now receiving and replying to WhatsApp messages</div>
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: '.6rem', flexWrap: 'wrap' }}>
                    <button className="btn btn-outline" style={{ fontSize: '.84rem' }} onClick={() => setWaConnected(false)}>✏️ Update Credentials</button>
                    <button className="btn btn-outline" style={{ color: '#F87171', borderColor: 'rgba(248,113,113,.35)', fontSize: '.84rem' }} onClick={disconnectWhatsApp}>✕ Disconnect</button>
                  </div>
                </div>
              ) : (
                <div>
                  <button
                    onClick={() => setShowWaGuide(v => !v)}
                    style={{ width: '100%', background: 'rgba(37,211,102,.06)', border: '1px solid rgba(37,211,102,.2)', borderRadius: 10, padding: '.75rem 1rem', marginBottom: '1.2rem', cursor: 'pointer', display: 'flex', justifyContent: 'space-between', alignItems: 'center', color: '#34D399', fontWeight: 700, fontSize: '.82rem' }}
                  >
                    <span>📋 How to get credentials from Meta (step-by-step)</span>
                    <span style={{ transition: 'transform .2s', transform: showWaGuide ? 'rotate(180deg)' : 'none' }}>▼</span>
                  </button>

                  {showWaGuide && (
                    <div style={{ background: 'rgba(37,211,102,.04)', border: '1px solid rgba(37,211,102,.15)', borderRadius: 12, padding: '1rem 1.2rem', marginBottom: '1.2rem', fontSize: '.82rem', color: '#94A3B8', lineHeight: 1.75 }}>
                      {[
                        ['1', 'Go to developers.facebook.com → Log in → "My Apps" → Create App → Choose Business'],
                        ['2', 'In your app dashboard → Add Product → WhatsApp → Set up'],
                        ['3', 'Go to WhatsApp → API Setup — you will see your Phone Number ID and a temporary Token'],
                        ['4', 'For a permanent token: go to Business Settings → System Users → Add → Generate Token with whatsapp_business_messaging permission'],
                        ['5', 'Go to WhatsApp → Configuration → Webhook → Edit → set URL to: https://royaa.site/api/whatsapp/webhook and Verify Token to: royaa-webhook-secret-2025'],
                        ['6', 'Subscribe to the messages field → Save'],
                        ['7', 'Paste your Phone Number ID and Access Token below and click Connect'],
                      ].map(([n, t]) => (
                        <div key={n} style={{ display: 'flex', gap: '.7rem', marginBottom: '.5rem' }}>
                          <span style={{ minWidth: 22, height: 22, borderRadius: '50%', background: 'rgba(37,211,102,.15)', border: '1px solid rgba(37,211,102,.3)', color: '#34D399', fontSize: '.7rem', fontWeight: 800, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, marginTop: '.1rem' }}>{n}</span>
                          <span>{t}</span>
                        </div>
                      ))}
                      <a href="https://developers.facebook.com" target="_blank" rel="noopener noreferrer" style={{ display: 'inline-flex', alignItems: 'center', gap: '.4rem', marginTop: '.5rem', background: 'rgba(37,211,102,.1)', border: '1px solid rgba(37,211,102,.3)', borderRadius: 8, padding: '.4rem .9rem', fontSize: '.78rem', fontWeight: 700, color: '#34D399', textDecoration: 'none' }}>🔗 Open Meta Developer Portal ↗</a>
                    </div>
                  )}

                  <F label="Phone Number ID" hint="Found in Meta → WhatsApp → API Setup. Looks like: 123456789012345">
                    <input className="form-control" value={waCreds.phone_number_id} onChange={e => setWaCreds({ ...waCreds, phone_number_id: e.target.value })} placeholder="123456789012345" />
                  </F>
                  <F label="Access Token" hint="Permanent system-user token from Meta Business Settings. Starts with EAAxxxxxxx...">
                    <input className="form-control" type="password" value={waCreds.access_token} onChange={e => setWaCreds({ ...waCreds, access_token: e.target.value })} placeholder="EAAxxxxxxxxxxxxxxx" autoComplete="new-password" />
                  </F>
                  <F label="Display Phone Number (optional)" hint="Your WhatsApp business number for display, e.g. +966501234567">
                    <input className="form-control" type="tel" value={waCreds.display_number} onChange={e => setWaCreds({ ...waCreds, display_number: e.target.value })} placeholder="+966501234567" />
                  </F>
                  <button className="btn btn-primary" onClick={connectWhatsApp} disabled={waSaving || !waCreds.phone_number_id || !waCreds.access_token} style={{ background: 'linear-gradient(135deg, #25D366, #128C7E)', boxShadow: '0 4px 16px rgba(37,211,102,.3)', width: '100%' }}>
                    {waSaving ? '⏳ Connecting…' : '💬 Connect WhatsApp'}
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}


