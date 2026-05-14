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

const EMAIL_PRESETS = [
  { key: 'gmail',    label: 'Gmail',        imap: 'imap.gmail.com',     smtp: 'smtp.gmail.com',     port: 993, note: 'Use an App Password — not your main Gmail password.' },
  { key: 'outlook',  label: 'Outlook/Hotmail', imap: 'outlook.office365.com', smtp: 'smtp.office365.com', port: 993, note: 'Use your Microsoft account email and password.' },
  { key: 'zoho',     label: 'Zoho Mail',    imap: 'imap.zoho.com',      smtp: 'smtp.zoho.com',      port: 993, note: 'Enable IMAP in Zoho Mail settings first.' },
  { key: 'yahoo',    label: 'Yahoo Mail',   imap: 'imap.mail.yahoo.com', smtp: 'smtp.mail.yahoo.com', port: 993, note: 'Generate an App Password from Yahoo security settings.' },
  { key: 'custom',   label: 'Custom / Corporate', imap: '',              smtp: '',                   port: 993, note: 'Enter your company mail server details. Contact your IT team if unsure.' },
];

const s = {
  overlay: { position:'fixed', inset:0, background:'linear-gradient(135deg,#070B14 0%,#0D1225 100%)', zIndex:1000, display:'flex', alignItems:'center', justifyContent:'center', padding:'1rem', fontFamily:'Inter,sans-serif' },
  card:    { background:'#111827', border:'1px solid rgba(255,255,255,.07)', borderRadius:20, padding:'2.5rem', width:'100%', maxWidth:560, boxShadow:'0 30px 80px rgba(0,0,0,.6)' },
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

  // Email tab: 'oauth' | 'imap'
  const [emailTab,   setEmailTab]   = useState('oauth');
  const [preset,     setPreset]     = useState('');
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

  async function connectOAuth(provider) {
    try {
      const d = await api('/oauth/' + provider + '/authorize');
      if (d.auth_url) window.location.href = d.auth_url;
      else setErr('OAuth is not configured for this provider.');
    } catch(e) { setErr(e.message); }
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

        {/* ── STEP 3: EMAIL CONNECTION ── */}
        {step === 3 && (
          <div>
            <h2 style={{ fontSize:'1.2rem', fontWeight:800, color:'#F1F5F9', marginBottom:'.3rem' }}>Connect Your Email Inbox</h2>
            <p style={{ color:'#64748B', fontSize:'.85rem', marginBottom:'1.2rem' }}>
              Royaa reads your inbox and sends replies on your behalf. Choose how to connect:
            </p>

            {/* Tab switcher */}
            <div style={{ display:'flex', background:'rgba(255,255,255,.04)', borderRadius:10, padding:3, marginBottom:'1.3rem' }}>
              {[['oauth','🔐 Quick Connect (OAuth)'],['imap','⚙️ Manual / Corporate Email']].map(([t,l]) => (
                <button key={t} onClick={() => { setEmailTab(t); setErr(''); setTestResult(null); }}
                  style={{ flex:1, padding:'.55rem', borderRadius:8, border:'none', background: emailTab===t ? 'rgba(124,58,237,.35)' : 'none', color: emailTab===t ? '#A78BFA' : '#475569', fontWeight:700, fontSize:'.8rem', cursor:'pointer', transition:'all .2s' }}>
                  {l}
                </button>
              ))}
            </div>

            {/* OAuth tab */}
            {emailTab === 'oauth' && (
              <div>
                <div style={s.info}>
                  ✅ <strong>Recommended for Gmail & Outlook users.</strong><br />
                  Click below and sign in with your Google or Microsoft account.<br />
                  Royaa only requests read + send permission — your password is never stored.
                </div>
                <div style={{ display:'flex', flexDirection:'column', gap:'.65rem' }}>
                  <button onClick={() => connectOAuth('google')} style={{ display:'flex', alignItems:'center', gap:'.8rem', padding:'.85rem 1.1rem', background:'rgba(255,255,255,.04)', border:'1.5px solid rgba(255,255,255,.1)', borderRadius:11, color:'#E2E8F0', fontWeight:600, fontSize:'.9rem', cursor:'pointer' }}
                    onMouseEnter={e => e.currentTarget.style.borderColor='#EA4335'} onMouseLeave={e => e.currentTarget.style.borderColor='rgba(255,255,255,.1)'}>
                    <img src="https://www.gstatic.com/firebasejs/ui/2.0.0/images/auth/google.svg" height={20} alt="G" onError={e=>e.target.style.display='none'} />
                    Connect Gmail
                    <span style={{ marginLeft:'auto', fontSize:'.73rem', color:'#475569' }}>@gmail.com</span>
                  </button>
                  <button onClick={() => connectOAuth('microsoft')} style={{ display:'flex', alignItems:'center', gap:'.8rem', padding:'.85rem 1.1rem', background:'rgba(255,255,255,.04)', border:'1.5px solid rgba(255,255,255,.1)', borderRadius:11, color:'#E2E8F0', fontWeight:600, fontSize:'.9rem', cursor:'pointer' }}
                    onMouseEnter={e => e.currentTarget.style.borderColor='#0078D4'} onMouseLeave={e => e.currentTarget.style.borderColor='rgba(255,255,255,.1)'}>
                    <img src="https://upload.wikimedia.org/wikipedia/commons/4/44/Microsoft_logo.svg" height={18} alt="MS" onError={e=>e.target.style.display='none'} />
                    Connect Outlook / Hotmail
                    <span style={{ marginLeft:'auto', fontSize:'.73rem', color:'#475569' }}>@outlook.com, @hotmail.com</span>
                  </button>
                </div>
              </div>
            )}

            {/* IMAP/SMTP tab */}
            {emailTab === 'imap' && (
              <div>
                <div style={s.info}>
                  🏢 <strong>For company emails</strong> like <em>support@yourcompany.com</em> or any custom domain.<br />
                  You'll need IMAP/SMTP access — ask your IT team or check your email provider's settings.
                </div>

                {/* Preset selector */}
                <div style={{ marginBottom:'1rem' }}>
                  <label style={s.label}>Email Provider</label>
                  <select style={s.inp} value={preset} onChange={e => applyPreset(e.target.value)}>
                    <option value="">— Select your provider —</option>
                    {EMAIL_PRESETS.map(p => <option key={p.key} value={p.key}>{p.label}</option>)}
                  </select>
                  {preset && (
                    <div style={{ marginTop:'.6rem', padding:'.6rem .9rem', background:'rgba(251,191,36,.07)', border:'1px solid rgba(251,191,36,.2)', borderRadius:8, fontSize:'.78rem', color:'#FCD34D' }}>
                      💡 {EMAIL_PRESETS.find(p=>p.key===preset)?.note}
                    </div>
                  )}
                </div>

                <div style={{ display:'grid', gridTemplateColumns:'1fr', gap:'.75rem' }}>
                  <div>
                    <label style={s.label}>Your Email Address</label>
                    <input style={s.inp} type="email" value={emailConn.imap_user} onChange={e => setEmailConn({...emailConn, imap_user:e.target.value, smtp_user:e.target.value})} placeholder="support@yourcompany.com" />
                  </div>
                  <div style={{ display:'grid', gridTemplateColumns:'3fr 1fr', gap:'.5rem' }}>
                    <div>
                      <label style={s.label}>IMAP Server (incoming)</label>
                      <input style={s.inp} value={emailConn.imap_host} onChange={e => setEmailConn({...emailConn, imap_host:e.target.value})} placeholder="imap.yourcompany.com" />
                    </div>
                    <div>
                      <label style={s.label}>Port</label>
                      <input style={s.inp} value={emailConn.imap_port} onChange={e => setEmailConn({...emailConn, imap_port:e.target.value})} placeholder="993" />
                    </div>
                  </div>
                  <div>
                    <label style={s.label}>IMAP Password / App Password</label>
                    <input style={s.inp} type="password" value={emailConn.imap_password} onChange={e => setEmailConn({...emailConn, imap_password:e.target.value})} placeholder="••••••••" />
                  </div>
                  <div style={{ display:'grid', gridTemplateColumns:'3fr 1fr', gap:'.5rem' }}>
                    <div>
                      <label style={s.label}>SMTP Server (outgoing)</label>
                      <input style={s.inp} value={emailConn.smtp_host} onChange={e => setEmailConn({...emailConn, smtp_host:e.target.value})} placeholder="smtp.yourcompany.com" />
                    </div>
                    <div>
                      <label style={s.label}>Port</label>
                      <input style={s.inp} value={emailConn.smtp_port} onChange={e => setEmailConn({...emailConn, smtp_port:e.target.value})} placeholder="587" />
                    </div>
                  </div>
                  <div>
                    <label style={s.label}>SMTP Password</label>
                    <input style={s.inp} type="password" value={emailConn.smtp_password} onChange={e => setEmailConn({...emailConn, smtp_password:e.target.value})} placeholder="••••••••  (usually same as IMAP)" />
                  </div>
                </div>

                {testResult && (
                  <div style={{ marginTop:'.75rem', padding:'.7rem 1rem', background: testResult.ok ? 'rgba(16,185,129,.1)' : 'rgba(239,68,68,.1)', border:`1px solid ${testResult.ok ? 'rgba(16,185,129,.3)' : 'rgba(239,68,68,.3)'}`, borderRadius:9, fontSize:'.83rem', color: testResult.ok ? '#6EE7B7' : '#FCA5A5' }}>
                    {testResult.ok ? '✅' : '❌'} {testResult.msg}
                  </div>
                )}

                {err && <div style={s.err}>⚠️ {err}</div>}
                <div style={{ display:'flex', gap:'.75rem', marginTop:'1.2rem' }}>
                  <button onClick={testIMAP} disabled={testing||!emailConn.imap_host||!emailConn.imap_user}
                    style={{ flex:1, padding:'.75rem', background:'none', border:'1.5px solid rgba(167,139,250,.3)', borderRadius:10, color:'#A78BFA', fontWeight:600, fontSize:'.85rem', cursor:'pointer', opacity: testing ? .6 : 1 }}>
                    {testing ? '⏳ Testing…' : '🔌 Test Connection'}
                  </button>
                  <button onClick={saveIMAP} disabled={saving||!emailConn.imap_host||!emailConn.imap_user}
                    style={{ flex:2, padding:'.75rem', background:'linear-gradient(135deg,#7C3AED,#4F46E5)', border:'none', borderRadius:10, color:'#fff', fontWeight:700, fontSize:'.88rem', cursor:'pointer', opacity: saving ? .6 : 1 }}>
                    {saving ? '⏳ Saving…' : 'Save & Continue →'}
                  </button>
                </div>
              </div>
            )}

            {err && emailTab==='oauth' && <div style={s.err}>⚠️ {err}</div>}
            <button style={{...s.skip, marginTop:'1rem'}} onClick={() => setStep(4)}>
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
