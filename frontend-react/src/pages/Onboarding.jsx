// src/pages/Onboarding.jsx
import { useState } from 'react';
import { api } from '../api';

const STEPS = [
  { n: 1, label: 'Welcome'   },
  { n: 2, label: 'Profile'   },
  { n: 3, label: 'Email'     },
  { n: 4, label: 'Ready'     },
];

const TONES = ['professional', 'friendly', 'formal'];
const LANGS = [
  { value: 'ar',   label: '🇸🇦 Arabic'      },
  { value: 'en',   label: '🇬🇧 English'     },
  { value: 'fr',   label: '🇫🇷 French'      },
  { value: 'both', label: '🌐 Auto-detect'  },
];

// Inline SVG logos — no external dependency
const LOGOS = {
  gmail: `data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 48 48'><path fill='%23EA4335' d='M6 40V14l18 13L42 14v26z'/><path fill='%23FBBC05' d='M6 14l18 13L42 14H6z'/><path fill='%23EA4335' d='M6 14h3v26H6z'/><path fill='%23C5221F' d='M39 14h3v26h-3z'/><path fill='%23fff' d='M6 14l18 13L42 14 24 27z'/></svg>`,
  outlook: `data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 48 48'><rect width='48' height='48' rx='6' fill='%230078D4'/><path fill='%23fff' d='M28 12h10v24H28z'/><path fill='%2350D9FF' d='M28 12h10v12H28z'/><rect x='30' y='26' width='6' height='2' fill='%23fff'/><rect x='30' y='30' width='6' height='2' fill='%23fff'/><ellipse cx='17' cy='24' rx='9' ry='11' fill='%23fff'/><ellipse cx='17' cy='24' rx='6' ry='8' fill='%230078D4'/></svg>`,
  yahoo: `data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 48 48'><rect width='48' height='48' rx='6' fill='%236001D2'/><text x='50%25' y='55%25' dominant-baseline='middle' text-anchor='middle' fill='white' font-size='22' font-weight='bold' font-family='Arial'>Y!</text></svg>`,
  zoho: `data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 48 48'><rect width='48' height='48' rx='6' fill='%23E42527'/><text x='50%25' y='56%25' dominant-baseline='middle' text-anchor='middle' fill='white' font-size='14' font-weight='bold' font-family='Arial'>ZOHO</text></svg>`,
};

const EMAIL_PRESETS = [
  { key: 'gmail',   label: 'Gmail',             logo: LOGOS.gmail,   imap: 'imap.gmail.com',          smtp: 'smtp.gmail.com',          port: 993 },
  { key: 'outlook', label: 'Outlook',            logo: LOGOS.outlook, imap: 'outlook.office365.com',   smtp: 'smtp.office365.com',      port: 993 },
  { key: 'zoho',    label: 'Zoho Mail',          logo: LOGOS.zoho,    imap: 'imap.zoho.com',           smtp: 'smtp.zoho.com',           port: 993 },
  { key: 'yahoo',   label: 'Yahoo Mail',         logo: LOGOS.yahoo,   imap: 'imap.mail.yahoo.com',     smtp: 'smtp.mail.yahoo.com',     port: 993 },
  { key: 'custom',  label: 'Custom / Corporate', logo: null,                                    imap: '',                        smtp: '',                        port: 993 },
];


const PROVIDER_GUIDE = {
  gmail:   { url:'https://myaccount.google.com/apppasswords', steps:['Open your Google Account → Security → 2-Step Verification (enable it first)','Go to myaccount.google.com/apppasswords','Select "Mail" and "Windows/Mac Computer"','Copy the 16-character password and paste it below'] },
  outlook: { url:'https://account.live.com/proofs/AppPassword', steps:['Sign in to account.microsoft.com → Security','Enable Two-step verification if not already active','Go to account.live.com/proofs/AppPassword','Create a new app password and enter it below'] },
  yahoo:   { url:'https://login.yahoo.com/account/security', steps:['Open login.yahoo.com/account/security','Enable Two-step verification','Click "Generate app password"','Paste the generated password below'] },
  zoho:    { url:'https://accounts.zoho.com/home#security/app-specific-password', steps:['Open accounts.zoho.com → Security','Enable Two-Factor Authentication','Go to "App-Specific Passwords" and create a password','Enable IMAP in Zoho Mail → Settings → Mail Accounts'] },
  custom:  { url:null, steps:['Get your IMAP/SMTP details from your hosting provider or IT team','IMAP is usually: imap.yourcompany.com — port 993','SMTP is usually: smtp.yourcompany.com — port 587','Use your account password or an App Password if available'] },
};

const s = {
  overlay: { position:'fixed', inset:0, background:'linear-gradient(135deg,#070B14 0%,#0D1225 100%)', zIndex:1000, display:'flex', alignItems:'center', justifyContent:'center', padding:'1rem', fontFamily:'Inter,sans-serif' },
  card:    { background:'#111827', border:'1px solid rgba(255,255,255,.07)', borderRadius:20, padding:'2.5rem', width:'100%', maxWidth:560, maxHeight:'90vh', overflowY:'auto', boxShadow:'0 30px 80px rgba(0,0,0,.6)' },
  inp:     { width:'100%', padding:'.75rem 1rem', background:'rgba(255,255,255,.05)', border:'1.5px solid rgba(167,139,250,.2)', borderRadius:10, color:'#E2E8F0', fontSize:'.9rem', boxSizing:'border-box', fontFamily:'Inter,sans-serif', outline:'none' },
  label:   { display:'block', fontSize:'.8rem', fontWeight:600, color:'#94A3B8', marginBottom:'.35rem', textTransform:'uppercase', letterSpacing:'.04em' },
  btn:     { width:'100%', padding:'.9rem', background:'linear-gradient(135deg,#7C3AED,#4F46E5)', color:'#fff', border:'none', borderRadius:10, fontWeight:700, fontSize:'.95rem', cursor:'pointer', boxShadow:'0 4px 20px rgba(124,58,237,.4)', transition:'opacity .2s' },
  skip:    { width:'100%', padding:'.7rem', background:'none', border:'1.5px solid rgba(255,255,255,.08)', borderRadius:10, color:'#475569', fontWeight:600, fontSize:'.85rem', cursor:'pointer', marginTop:'.6rem' },
  info:    { background:'rgba(99,102,241,.1)', border:'1px solid rgba(99,102,241,.25)', borderRadius:10, padding:'.9rem 1rem', fontSize:'.82rem', color:'#A5B4FC', lineHeight:1.6, marginBottom:'.8rem' },
  err:     { background:'rgba(239,68,68,.1)', border:'1px solid rgba(239,68,68,.25)', borderRadius:10, padding:'.75rem 1rem', fontSize:'.83rem', color:'#FCA5A5', marginTop:'1rem' },
};

export default function Onboarding({ company, onDone }) {
  const [step,    setStep]    = useState(1);
  const [saving,  setSaving]  = useState(false);
  const [err,     setErr]     = useState('');
  const [profile, setProfile] = useState({ name: company?.name || '', industry: '', tone: 'professional', default_language: 'ar', signature: '' });

  const [preset,     setPreset]     = useState('');
  const [showGuide,  setShowGuide]  = useState(false);
  const [emailConn,  setEmailConn]  = useState({ imap_host:'', imap_user:'', imap_password:'', imap_port:'993', smtp_host:'', smtp_user:'', smtp_password:'', smtp_port:'587' });
  const [testing,    setTesting]    = useState(false);
  const [testResult, setTestResult] = useState(null);

  const progress = ((step - 1) / (STEPS.length - 1)) * 100;

  async function saveProfile() {
    setSaving(true); setErr('');
    try { await api('/settings/profile', { method:'PUT', body: JSON.stringify(profile) }); setStep(3); }
    catch(e) { setErr(e.message); }
    setSaving(false);
  }

  function applyPreset(key) {
    setPreset(key);
    const p = EMAIL_PRESETS.find(x => x.key === key);
    if (!p) return;
    setEmailConn(c => ({ ...c, imap_host: p.imap, smtp_host: p.smtp, imap_port: String(p.port) }));
    setShowGuide(true);
    setTestResult(null);
  }

  async function saveIMAP() {
    setSaving(true); setErr('');
    try {
      await api('/settings/email-connection', { method:'PUT', body: JSON.stringify({ ...emailConn }) });
      setStep(4);
    } catch(e) { setErr(e.message); }
    setSaving(false);
  }

  async function testIMAP() {
    setTesting(true); setTestResult(null);
    try {
      const d = await api('/settings/test-connection', { method:'POST', body: JSON.stringify({ imap_host: emailConn.imap_host, imap_user: emailConn.imap_user, imap_password: emailConn.imap_password }) });
      setTestResult({ ok: d.status === 'ok', msg: d.message });
    } catch(e) { setTestResult({ ok:false, msg: e.message }); }
    setTesting(false);
  }

  async function finish() {
    setSaving(true);
    try { await api('/settings/complete-onboarding', { method:'POST' }); onDone(); }
    catch { onDone(); }
    setSaving(false);
  }

  return (
    <div style={s.overlay}>
      <div style={s.card}>

        {/* Logo */}
        <div style={{ textAlign:'center', marginBottom:'1.5rem' }}>
          <div style={{ display:'inline-flex', alignItems:'center', gap:'.5rem', fontWeight:800, fontSize:'1.4rem', color:'#A78BFA' }}>
            <span style={{ background:'linear-gradient(135deg,#7C3AED,#4F46E5)', borderRadius:9, width:32, height:32, display:'flex', alignItems:'center', justifyContent:'center', color:'#fff', fontSize:'.95rem' }}>✦</span>
            Royaa
          </div>
        </div>

        {/* Step indicator */}
        <div style={{ display:'flex', alignItems:'center', gap:0, marginBottom:'1.8rem' }}>
          {STEPS.map((st, i) => (
            <div key={st.n} style={{ display:'flex', alignItems:'center', flex: i < STEPS.length - 1 ? 1 : 0 }}>
              <div style={{ display:'flex', flexDirection:'column', alignItems:'center', gap:4 }}>
                <div style={{ width:28, height:28, borderRadius:'50%', background: step >= st.n ? 'linear-gradient(135deg,#7C3AED,#4F46E5)' : 'rgba(255,255,255,.06)', border: step === st.n ? '2px solid #7C3AED' : '2px solid transparent', display:'flex', alignItems:'center', justifyContent:'center', fontSize:'.75rem', fontWeight:700, color: step >= st.n ? '#fff' : '#475569', transition:'all .3s' }}>
                  {step > st.n ? '✓' : st.n}
                </div>
                <div style={{ fontSize:'.65rem', color: step >= st.n ? '#A78BFA' : '#475569', fontWeight:600, whiteSpace:'nowrap' }}>{st.label}</div>
              </div>
              {i < STEPS.length - 1 && (
                <div style={{ flex:1, height:2, background: step > st.n ? 'linear-gradient(90deg,#7C3AED,#4F46E5)' : 'rgba(255,255,255,.06)', margin:'0 6px', marginBottom:18, transition:'background .3s' }} />
              )}
            </div>
          ))}
        </div>

        {/* ── STEP 1: WELCOME ── */}
        {step === 1 && (
          <div style={{ textAlign:'center' }}>
            <div style={{ fontSize:'3.2rem', marginBottom:'.8rem' }}>👋</div>
            <h2 style={{ fontSize:'1.45rem', fontWeight:800, color:'#F1F5F9', marginBottom:'.5rem' }}>
              Welcome to Royaa!
            </h2>
            <p style={{ color:'#64748B', fontSize:'.9rem', lineHeight:1.75, marginBottom:'1.8rem' }}>
              Your AI-powered email assistant that reads your inbox,<br />
              understands your customers, and replies automatically —<br />
              in Arabic, English, or French.
            </p>
            <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr 1fr', gap:'.75rem', marginBottom:'2rem' }}>
              {[
                { icon:'🤖', title:'Auto-Reply', desc:'AI drafts & sends replies instantly' },
                { icon:'📥', title:'Inbox',      desc:'All emails organized in one place' },
                { icon:'📚', title:'Knowledge',  desc:'Train AI with your own documents' },
              ].map(f => (
                <div key={f.title} style={{ background:'rgba(124,58,237,.07)', border:'1px solid rgba(124,58,237,.18)', borderRadius:12, padding:'1rem .6rem' }}>
                  <div style={{ fontSize:'1.6rem', marginBottom:'.35rem' }}>{f.icon}</div>
                  <div style={{ fontSize:'.8rem', fontWeight:700, color:'#A78BFA', marginBottom:'.2rem' }}>{f.title}</div>
                  <div style={{ fontSize:'.72rem', color:'#475569', lineHeight:1.5 }}>{f.desc}</div>
                </div>
              ))}
            </div>
            <button style={s.btn} onClick={() => setStep(2)}>
              Let's get started →
            </button>
            <p style={{ marginTop:'1rem', fontSize:'.78rem', color:'#334155' }}>Takes less than 2 minutes • No credit card required to start</p>
          </div>
        )}

        {/* ── STEP 2: PROFILE ── */}
        {step === 2 && (
          <div>
            <h2 style={{ fontSize:'1.2rem', fontWeight:800, color:'#F1F5F9', marginBottom:'.3rem' }}>Tell us about your business</h2>
            <p style={{ color:'#64748B', fontSize:'.85rem', marginBottom:'1.5rem' }}>
              This helps the AI represent your brand with the right voice and language.
            </p>
            <div style={{ display:'flex', flexDirection:'column', gap:'.9rem' }}>
              <div>
                <label style={s.label}>Company Name *</label>
                <input style={s.inp} value={profile.name} onChange={e => setProfile({...profile, name:e.target.value})} placeholder="e.g. Acme Solutions" />
              </div>
              <div>
                <label style={s.label}>Industry</label>
                <input style={s.inp} value={profile.industry} onChange={e => setProfile({...profile, industry:e.target.value})} placeholder="e.g. E-commerce, Healthcare, SaaS, Real Estate…" />
              </div>
              <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:'.75rem' }}>
                <div>
                  <label style={s.label}>Reply Tone</label>
                  <select style={s.inp} value={profile.tone} onChange={e => setProfile({...profile, tone:e.target.value})}>
                    {TONES.map(t => <option key={t} value={t}>{t.charAt(0).toUpperCase()+t.slice(1)}</option>)}
                  </select>
                </div>
                <div>
                  <label style={s.label}>Reply Language</label>
                  <select style={s.inp} value={profile.default_language} onChange={e => setProfile({...profile, default_language:e.target.value})}>
                    {LANGS.map(l => <option key={l.value} value={l.value}>{l.label}</option>)}
                  </select>
                </div>
              </div>
              <div>
                <label style={s.label}>Email Signature (optional)</label>
                <textarea style={{...s.inp, resize:'vertical'}} rows={2} value={profile.signature} onChange={e => setProfile({...profile, signature:e.target.value})} placeholder="Best regards,&#10;Your Name — Acme Solutions" />
              </div>
            </div>
            {err && <div style={s.err}>⚠️ {err}</div>}
            <div style={{ marginTop:'1.5rem' }}>
              <button style={{...s.btn, opacity: saving||!profile.name ? .5 : 1}} disabled={saving||!profile.name} onClick={saveProfile}>
                {saving ? '⏳ Saving…' : 'Save & Continue →'}
              </button>
              <button style={s.skip} onClick={() => setStep(3)}>Skip — I'll fill this in later</button>
            </div>
          </div>
        )}

        {/* ── STEP 3: EMAIL CONNECTION (App Password) ── */}
        {step === 3 && (
          <div>
            <h2 style={{ fontSize:'1.2rem', fontWeight:800, color:'#F1F5F9', marginBottom:'.3rem' }}>Connect Your Email Inbox</h2>
            <p style={{ color:'#64748B', fontSize:'.85rem', marginBottom:'1rem' }}>
              Connect using an <strong style={{color:'#A5B4FC'}}>App Password</strong> — works with Gmail, Outlook, Yahoo, Zoho, or any custom email.
            </p>

            {/* App Password explainer */}
            <div style={{ display:'flex', gap:'.65rem', alignItems:'flex-start', ...s.info, marginBottom:'1.1rem' }}>
              <span style={{ fontSize:'1.1rem', lineHeight:1 }}>🔐</span>
              <p style={{ margin:0, fontSize:'.8rem', lineHeight:1.7 }}>
                <strong>App Password</strong> is a special password from your email security settings — different from your account password. Your real password is never stored.
              </p>
            </div>

            {/* ── Provider cards with icon ── */}
            <div style={{ marginBottom:'1.1rem' }}>
              <label style={{ ...s.label, marginBottom:'.55rem', display:'block' }}>Select your email provider</label>
              <div style={{ display:'grid', gridTemplateColumns:'repeat(3,1fr)', gap:'.45rem' }}>
                {EMAIL_PRESETS.map(p => {
                  const active = preset === p.key;
                  return (
                    <button key={p.key} onClick={() => applyPreset(p.key)} style={{
                      padding:'.7rem .4rem .6rem',
                      borderRadius:11,
                      border:`1.5px solid ${active ? '#7C3AED' : 'rgba(255,255,255,.07)'}`,
                      background: active ? 'linear-gradient(135deg,rgba(124,58,237,.22),rgba(79,70,229,.14))' : 'rgba(255,255,255,.03)',
                      color: active ? '#C4B5FD' : '#64748B',
                      fontWeight:700, fontSize:'.72rem', cursor:'pointer',
                      transition:'all .18s', textAlign:'center',
                      boxShadow: active ? '0 0 0 3px rgba(124,58,237,.15)' : 'none',
                      display:'flex', flexDirection:'column', alignItems:'center', gap:'.3rem',
                    }}>
                      {p.logo
                        ? <img src={p.logo} alt={p.label} style={{ width:32, height:32, borderRadius:7, objectFit:'contain', background:'#fff', padding:2 }} />
                        : <span style={{ width:32, height:32, borderRadius:7, background:'rgba(99,102,241,.15)', display:'flex', alignItems:'center', justifyContent:'center', fontSize:'1.1rem' }}>🏢</span>
                      }
                      <span style={{ lineHeight:1.2 }}>{p.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* ── Step-by-step guide ── */}
            {showGuide && preset && PROVIDER_GUIDE[preset] && (
              <div style={{ borderRadius:12, overflow:'hidden', marginBottom:'1.1rem', border:'1px solid rgba(251,191,36,.2)' }}>
                {/* Guide header */}
                <div style={{ background:'linear-gradient(135deg,rgba(251,191,36,.12),rgba(245,158,11,.07))', padding:'.65rem .9rem', display:'flex', justifyContent:'space-between', alignItems:'center' }}>
                  <span style={{ display:'flex', alignItems:'center', gap:'.4rem', fontWeight:700, color:'#FCD34D', fontSize:'.79rem' }}>
                    <span style={{ fontSize:'.95rem' }}>📋</span>
                    How to get an App Password — <strong>{EMAIL_PRESETS.find(p2 => p2.key === preset)?.label}</strong>
                  </span>
                  <button onClick={() => setShowGuide(false)} style={{ background:'rgba(255,255,255,.06)', border:'1px solid rgba(255,255,255,.1)', color:'#94A3B8', cursor:'pointer', borderRadius:6, width:22, height:22, fontSize:'.75rem', display:'flex', alignItems:'center', justifyContent:'center' }}>✕</button>
                </div>
                {/* Numbered steps */}
                <div style={{ padding:'.8rem .9rem', background:'rgba(251,191,36,.03)' }}>
                  <div style={{ display:'flex', flexDirection:'column', gap:'.5rem' }}>
                    {PROVIDER_GUIDE[preset].steps.map((st, i) => (
                      <div key={i} style={{ display:'flex', gap:'.6rem', alignItems:'flex-start' }}>
                        <span style={{ minWidth:20, height:20, borderRadius:'50%', background:'rgba(251,191,36,.15)', border:'1px solid rgba(251,191,36,.3)', color:'#FCD34D', fontSize:'.65rem', fontWeight:800, display:'flex', alignItems:'center', justifyContent:'center', marginTop:'.08rem' }}>{i+1}</span>
                        <span style={{ fontSize:'.78rem', color:'#94A3B8', lineHeight:1.65 }}>{st}</span>
                      </div>
                    ))}
                  </div>
                  {PROVIDER_GUIDE[preset].url && (
                    <a href={PROVIDER_GUIDE[preset].url} target="_blank" rel="noopener noreferrer"
                      style={{ display:'inline-flex', alignItems:'center', gap:'.35rem', marginTop:'.7rem', background:'rgba(251,191,36,.1)', border:'1px solid rgba(251,191,36,.3)', borderRadius:7, padding:'.38rem .8rem', fontSize:'.75rem', fontWeight:700, color:'#FCD34D', textDecoration:'none' }}>
                      🔗 Open App Password page ↗
                    </a>
                  )}
                </div>
              </div>
            )}

            {/* ── Fields ── */}
            <div style={{ display:'grid', gap:'.7rem' }}>
              <div>
                <label style={s.label}>Your email address</label>
                <input style={s.inp} type="email" value={emailConn.imap_user} onChange={e => setEmailConn({...emailConn, imap_user:e.target.value, smtp_user:e.target.value})} placeholder="support@yourcompany.com" />
              </div>
              <div>
                <label style={s.label}>App Password</label>
                <input style={s.inp} type="password" autoComplete="new-password" value={emailConn.imap_password} onChange={e => setEmailConn({...emailConn, imap_password:e.target.value})} placeholder="Paste your App Password here…" />
              </div>
              <details>
                <summary style={{ cursor:'pointer', fontSize:'.77rem', color:'#475569', userSelect:'none', padding:'.35rem .55rem', background:'rgba(255,255,255,.03)', borderRadius:7, border:'1px solid rgba(255,255,255,.06)' }}>
                  ⚙️ Server settings <span style={{ color:'#334155', fontWeight:400 }}>(auto-filled when you pick a provider)</span>
                </summary>
                <div style={{ marginTop:'.65rem', padding:'.8rem', background:'rgba(255,255,255,.02)', borderRadius:9, border:'1px solid rgba(255,255,255,.05)' }}>
                  <div style={{ display:'grid', gridTemplateColumns:'3fr 1fr', gap:'.45rem' }}>
                    <div><label style={s.label}>IMAP Host</label><input style={s.inp} value={emailConn.imap_host} onChange={e => setEmailConn({...emailConn, imap_host:e.target.value})} placeholder="imap.yourcompany.com" /></div>
                    <div><label style={s.label}>Port</label><input style={s.inp} value={emailConn.imap_port} onChange={e => setEmailConn({...emailConn, imap_port:e.target.value})} /></div>
                  </div>
                  <div style={{ display:'grid', gridTemplateColumns:'3fr 1fr', gap:'.45rem', marginTop:'.45rem' }}>
                    <div><label style={s.label}>SMTP Host</label><input style={s.inp} value={emailConn.smtp_host} onChange={e => setEmailConn({...emailConn, smtp_host:e.target.value})} placeholder="smtp.yourcompany.com" /></div>
                    <div><label style={s.label}>Port</label><input style={s.inp} value={emailConn.smtp_port} onChange={e => setEmailConn({...emailConn, smtp_port:e.target.value})} /></div>
                  </div>
                </div>
              </details>
            </div>

            {testResult && (
              <div style={{ marginTop:'.75rem', padding:'.65rem .9rem', background: testResult.ok ? 'rgba(16,185,129,.08)' : 'rgba(239,68,68,.08)', border:`1px solid ${testResult.ok ? 'rgba(16,185,129,.25)' : 'rgba(239,68,68,.25)'}`, borderRadius:9, fontSize:'.82rem', color: testResult.ok ? '#6EE7B7' : '#FCA5A5', display:'flex', alignItems:'center', gap:'.5rem' }}>
                {testResult.ok ? '✅' : '❌'} {testResult.msg}
              </div>
            )}
            {err && <div style={s.err}>⚠️ {err}</div>}

            <div style={{ display:'flex', gap:'.7rem', marginTop:'1.2rem' }}>
              <button onClick={testIMAP} disabled={testing||!emailConn.imap_host||!emailConn.imap_user}
                style={{ flex:1, padding:'.75rem', background:'none', border:'1.5px solid rgba(167,139,250,.3)', borderRadius:10, color:'#A78BFA', fontWeight:600, fontSize:'.85rem', cursor:'pointer', opacity: testing ? .6 : 1, transition:'opacity .2s' }}>
                {testing ? '⏳ Testing…' : '🔌 Test'}
              </button>
              <button onClick={saveIMAP} disabled={saving||!emailConn.imap_host||!emailConn.imap_user}
                style={{ flex:2, padding:'.75rem', background:'linear-gradient(135deg,#7C3AED,#4F46E5)', border:'none', borderRadius:10, color:'#fff', fontWeight:700, fontSize:'.88rem', cursor:'pointer', opacity: saving ? .6 : 1, boxShadow:'0 4px 15px rgba(124,58,237,.35)', transition:'opacity .2s' }}>
                {saving ? '⏳ Saving…' : 'Save & Continue →'}
              </button>
            </div>
            <button style={{...s.skip, marginTop:'.6rem'}} onClick={() => setStep(4)}>
              Skip — I'll connect email later in Settings
            </button>
          </div>
        )}

        {/* ── STEP 4: READY ── */}
        {step === 4 && (
          <div style={{ textAlign:'center' }}>
            <div style={{ fontSize:'3.5rem', marginBottom:'1rem' }}>🚀</div>
            <h2 style={{ fontSize:'1.4rem', fontWeight:800, color:'#F1F5F9', marginBottom:'.5rem' }}>You're all set!</h2>
            <p style={{ color:'#64748B', fontSize:'.9rem', lineHeight:1.75, marginBottom:'2rem' }}>
              Your Royaa dashboard is ready. Here's what to do next:
            </p>
            <div style={{ display:'flex', flexDirection:'column', gap:'.6rem', marginBottom:'2rem', textAlign:'left' }}>
              {[
                { n:'1', icon:'📚', title:'Upload your Knowledge Base', desc:'Add PDFs or docs so the AI answers accurately.' },
                { n:'2', icon:'📥', title:'Check your Inbox', desc:'Incoming emails appear here for AI review.' },
                { n:'3', icon:'⚡', title:'Watch the AI work', desc:'It auto-replies to emails based on your knowledge.' },
              ].map(item => (
                <div key={item.n} style={{ display:'flex', gap:'.9rem', alignItems:'flex-start', background:'rgba(124,58,237,.06)', border:'1px solid rgba(124,58,237,.15)', borderRadius:12, padding:'.9rem 1rem' }}>
                  <div style={{ width:28, height:28, minWidth:28, borderRadius:'50%', background:'linear-gradient(135deg,#7C3AED,#4F46E5)', display:'flex', alignItems:'center', justifyContent:'center', fontSize:'.75rem', fontWeight:700, color:'#fff' }}>{item.n}</div>
                  <div>
                    <div style={{ fontWeight:700, color:'#E2E8F0', fontSize:'.88rem' }}>{item.icon} {item.title}</div>
                    <div style={{ color:'#64748B', fontSize:'.8rem', marginTop:'.15rem' }}>{item.desc}</div>
                  </div>
                </div>
              ))}
            </div>
            <button style={s.btn} disabled={saving} onClick={finish}>
              {saving ? '⏳ Setting up…' : 'Go to Dashboard →'}
            </button>
          </div>
        )}

      </div>
    </div>
  );
}
