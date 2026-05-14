// src/pages/Settings.jsx
import { useEffect, useState } from 'react';
import { api } from '../api';

const EMAIL_PRESETS = [
  { key:'gmail',    label:'Gmail',              imap:'imap.gmail.com',          smtp:'smtp.gmail.com',          iport:'993', sport:'587', note:'Use a Gmail App Password — not your main password. Enable it at myaccount.google.com → Security → App Passwords.' },
  { key:'outlook',  label:'Outlook / Hotmail',  imap:'outlook.office365.com',   smtp:'smtp.office365.com',      iport:'993', sport:'587', note:'Use your Microsoft email + password. For work accounts, contact your IT admin.' },
  { key:'zoho',     label:'Zoho Mail',          imap:'imap.zoho.com',           smtp:'smtp.zoho.com',           iport:'993', sport:'587', note:'Enable IMAP in Zoho Mail → Settings → Mail Accounts → IMAP.' },
  { key:'yahoo',    label:'Yahoo Mail',         imap:'imap.mail.yahoo.com',     smtp:'smtp.mail.yahoo.com',     iport:'993', sport:'587', note:'Generate an App Password from Yahoo Account Security settings.' },
  { key:'custom',   label:'Custom / Corporate', imap:'',                        smtp:'',                        iport:'993', sport:'587', note:'Enter your company mail server. If unsure, contact your IT/hosting provider.' },
];

const TONES = ['professional','friendly','formal'];
const LANGS = [
  { value:'ar',   label:'🇸🇦 Arabic' },
  { value:'en',   label:'🇬🇧 English' },
  { value:'fr',   label:'🇫🇷 French' },
  { value:'both', label:'🌐 Auto-detect' },
];

export default function Settings({ showToast }) {
  const [profile, setProfile]   = useState({ name:'', industry:'', tone:'professional', default_language:'ar', signature:'' });
  const [ai,      setAi]        = useState({ ai_instructions:'', auto_send_threshold:80 });
  const [oauthConn, setOauthConn] = useState(null);
  const [emailConn, setEmailConn] = useState({ imap_host:'', imap_user:'', imap_port:'993', smtp_host:'', smtp_user:'', smtp_port:'587' });
  const [passes,  setPasses]    = useState({ imap:'', smtp:'' });
  const [preset,  setPreset]    = useState('');
  const [emailTab, setEmailTab] = useState('oauth');
  const [saving,  setSaving]    = useState('');
  const [testing, setTesting]   = useState(false);
  const [testRes, setTestRes]   = useState(null);

  useEffect(() => {
    api('/settings').then(d => {
      setProfile(d.profile || {});
      const ec = d.email_connection || {};
      setEmailConn({ imap_host:ec.imap_host||'', imap_user:ec.imap_user||'', imap_port:ec.imap_port||'993', smtp_host:ec.smtp_host||'', smtp_user:ec.smtp_user||'', smtp_port:ec.smtp_port||'587' });
      setAi({ ai_instructions:d.ai_config?.ai_instructions||'', auto_send_threshold:d.ai_config?.auto_send_threshold||80 });
      if (ec.oauth_provider) setOauthConn({ provider:ec.oauth_provider, email:ec.imap_user });
      else if (ec.imap_host) setEmailTab('imap');
    }).catch(() => {});
  }, []);

  function applyPreset(key) {
    setPreset(key);
    const p = EMAIL_PRESETS.find(x => x.key === key);
    if (!p) return;
    setEmailConn(c => ({ ...c, imap_host:p.imap, smtp_host:p.smtp, imap_port:p.iport, smtp_port:p.sport }));
  }

  async function saveProfile() {
    setSaving('profile');
    try { await api('/settings/profile', { method:'PUT', body:JSON.stringify(profile) }); showToast('Profile saved!','success'); }
    catch { showToast('Failed to save profile.','error'); }
    setSaving('');
  }

  async function saveIMAP() {
    setSaving('imap');
    try {
      await api('/settings/email-connection', { method:'PUT', body:JSON.stringify({ imap_host:emailConn.imap_host, imap_user:emailConn.imap_user, imap_password:passes.imap||undefined, imap_port:emailConn.imap_port, smtp_host:emailConn.smtp_host, smtp_user:emailConn.smtp_user||emailConn.imap_user, smtp_password:passes.smtp||passes.imap||undefined, smtp_port:emailConn.smtp_port }) });
      showToast('✅ Email connection saved!','success');
      setTestRes(null);
    } catch(e) { showToast('Save failed: '+e.message,'error'); }
    setSaving('');
  }

  async function testConn() {
    setTesting(true); setTestRes(null);
    try {
      const d = await api('/settings/test-connection', { method:'POST', body:JSON.stringify({ imap_host:emailConn.imap_host, imap_user:emailConn.imap_user, imap_password:passes.imap }) });
      setTestRes({ ok:d.status==='ok', msg:d.message });
      showToast(d.message, d.status==='ok' ? 'success' : 'error');
    } catch(e) { setTestRes({ ok:false, msg:e.message }); showToast('Test failed: '+e.message,'error'); }
    setTesting(false);
  }

  async function connectOAuth(provider) {
    try {
      const d = await api('/oauth/'+provider+'/authorize');
      if (d.auth_url) window.location.href = d.auth_url;
      else showToast('OAuth not configured for '+provider,'error');
    } catch(e) { showToast('OAuth error: '+e.message,'error'); }
  }

  async function disconnectOAuth() {
    if (!confirm('Disconnect email account?')) return;
    await api('/oauth/disconnect', { method:'DELETE' });
    setOauthConn(null);
    showToast('Email disconnected.','success');
  }

  async function saveAI() {
    setSaving('ai');
    try { await api('/settings/ai-config', { method:'PUT', body:JSON.stringify(ai) }); showToast('AI config saved!','success'); }
    catch { showToast('Save failed.','error'); }
    setSaving('');
  }

  const F = ({ label, hint, children }) => (
    <div className="form-group">
      <label>{label}</label>
      {children}
      {hint && <div style={{ fontSize:'.75rem', color:'#475569', marginTop:'.3rem' }}>{hint}</div>}
    </div>
  );

  const activePresetNote = EMAIL_PRESETS.find(p => p.key === preset)?.note;

  return (
    <div className="page-content">
      <h2 className="page-title">Settings</h2>
      <div className="grid-2">

        {/* ── Company Profile ── */}
        <div className="card">
          <h3 style={{ marginBottom:'1rem' }}>🏢 Company Profile</h3>
          <p style={{ fontSize:'.82rem', color:'var(--sub)', marginBottom:'1.2rem' }}>
            The AI uses this information to represent your brand in every reply.
          </p>
          <F label="Company Name"><input className="form-control" value={profile.name||''} onChange={e => setProfile({...profile, name:e.target.value})} placeholder="e.g. Acme Solutions" /></F>
          <F label="Industry" hint="Helps the AI understand your business context.">
            <input className="form-control" value={profile.industry||''} onChange={e => setProfile({...profile, industry:e.target.value})} placeholder="E-commerce, Healthcare, SaaS…" />
          </F>
          <F label="Reply Tone">
            <select className="form-control" value={profile.tone||'professional'} onChange={e => setProfile({...profile, tone:e.target.value})}>
              {TONES.map(t => <option key={t} value={t}>{t.charAt(0).toUpperCase()+t.slice(1)}</option>)}
            </select>
          </F>
          <F label="Default Reply Language">
            <select className="form-control" value={profile.default_language||'ar'} onChange={e => setProfile({...profile, default_language:e.target.value})}>
              {LANGS.map(l => <option key={l.value} value={l.value}>{l.label}</option>)}
            </select>
          </F>
          <F label="Email Signature" hint="Appended at the end of every AI reply.">
            <textarea className="form-control" rows={3} value={profile.signature||''} onChange={e => setProfile({...profile, signature:e.target.value})} placeholder={'Best regards,\nYour Name — Acme Solutions\nsupport@acme.com'} />
          </F>
          <button className="btn btn-primary" onClick={saveProfile} disabled={saving==='profile'}>
            {saving==='profile' ? '⏳ Saving…' : 'Save Profile'}
          </button>
        </div>

        <div>
          {/* ── Email Connection ── */}
          <div className="card" style={{ marginBottom:'1.5rem' }}>
            <div style={{ display:'flex', justifyContent:'space-between', alignItems:'flex-start', marginBottom:'.5rem' }}>
              <h3>📧 Email Connection</h3>
              {oauthConn && (
                <span style={{ fontSize:'.75rem', fontWeight:700, color:'var(--green)', background:'rgba(16,185,129,.1)', padding:'.25rem .6rem', borderRadius:20 }}>
                  ✅ Connected
                </span>
              )}
            </div>

            {/* Connected state */}
            {oauthConn ? (
              <div>
                <div style={{ background:'rgba(16,185,129,.07)', border:'1px solid rgba(16,185,129,.2)', borderRadius:10, padding:'1rem', marginBottom:'1rem' }}>
                  <div style={{ fontWeight:700, color:'var(--green)', fontSize:'.9rem', marginBottom:'.3rem' }}>
                    {oauthConn.provider === 'google' ? '🔴 Gmail' : '🔵 Outlook'} Connected
                  </div>
                  <div style={{ fontSize:'.83rem', color:'var(--sub)' }}>📬 {oauthConn.email}</div>
                  <div style={{ fontSize:'.78rem', color:'var(--sub)', marginTop:'.3rem' }}>Royaa is monitoring this inbox and sending replies automatically.</div>
                </div>
                <button className="btn btn-outline" style={{ color:'var(--red)', borderColor:'var(--red)', fontSize:'.85rem' }} onClick={disconnectOAuth}>
                  ✕ Disconnect Email
                </button>
              </div>
            ) : (
              <>
                <p style={{ fontSize:'.82rem', color:'var(--sub)', marginBottom:'1rem' }}>
                  Connect an email inbox so Royaa can monitor and reply to customer emails.
                </p>

                {/* Tab switcher */}
                <div style={{ display:'flex', background:'rgba(255,255,255,.03)', borderRadius:9, padding:3, marginBottom:'1.1rem' }}>
                  {[['oauth','🔐 OAuth (Gmail / Outlook)'],['imap','⚙️ Corporate / Custom Email']].map(([t,l]) => (
                    <button key={t} onClick={() => { setEmailTab(t); setTestRes(null); }}
                      style={{ flex:1, padding:'.5rem', borderRadius:7, border:'none', background: emailTab===t ? 'rgba(124,58,237,.3)' : 'none', color: emailTab===t ? '#A78BFA' : 'var(--sub)', fontWeight:700, fontSize:'.78rem', cursor:'pointer', transition:'all .2s' }}>
                      {l}
                    </button>
                  ))}
                </div>

                {/* OAuth tab */}
                {emailTab === 'oauth' && (
                  <div>
                    <div style={{ background:'rgba(99,102,241,.08)', border:'1px solid rgba(99,102,241,.2)', borderRadius:9, padding:'.8rem 1rem', fontSize:'.8rem', color:'#A5B4FC', lineHeight:1.65, marginBottom:'1rem' }}>
                      🔐 <strong>Recommended.</strong> Sign in with Google or Microsoft — your password is never stored. Royaa only gets permission to read & send emails.
                    </div>
                    <div style={{ display:'flex', flexDirection:'column', gap:'.6rem' }}>
                      <button className="btn-oauth" onClick={() => connectOAuth('google')} style={{ display:'flex', alignItems:'center', gap:'.7rem', padding:'.8rem 1rem', justifyContent:'flex-start' }}>
                        <img src="https://www.gstatic.com/firebasejs/ui/2.0.0/images/auth/google.svg" height={18} alt="G" onError={e=>e.target.style.display='none'} />
                        <span>Connect Gmail</span>
                        <span style={{ marginLeft:'auto', fontSize:'.72rem', color:'#475569' }}>@gmail.com</span>
                      </button>
                      <button className="btn-oauth" onClick={() => connectOAuth('microsoft')} style={{ display:'flex', alignItems:'center', gap:'.7rem', padding:'.8rem 1rem', justifyContent:'flex-start' }}>
                        <img src="https://upload.wikimedia.org/wikipedia/commons/4/44/Microsoft_logo.svg" height={16} alt="MS" onError={e=>e.target.style.display='none'} />
                        <span>Connect Outlook / Hotmail</span>
                        <span style={{ marginLeft:'auto', fontSize:'.72rem', color:'#475569' }}>@outlook.com</span>
                      </button>
                    </div>
                  </div>
                )}

                {/* IMAP tab */}
                {emailTab === 'imap' && (
                  <div>
                    <div style={{ background:'rgba(251,191,36,.06)', border:'1px solid rgba(251,191,36,.2)', borderRadius:9, padding:'.8rem 1rem', fontSize:'.8rem', color:'#FCD34D', lineHeight:1.65, marginBottom:'1rem' }}>
                      🏢 For company emails like <strong>support@yourcompany.com</strong>. You'll need IMAP/SMTP settings from your hosting provider or IT team.
                    </div>

                    {/* Provider picker */}
                    <F label="Email Provider">
                      <select className="form-control" value={preset} onChange={e => applyPreset(e.target.value)}>
                        <option value="">— Select to auto-fill server settings —</option>
                        {EMAIL_PRESETS.map(p => <option key={p.key} value={p.key}>{p.label}</option>)}
                      </select>
                    </F>
                    {activePresetNote && (
                      <div style={{ background:'rgba(99,102,241,.08)', border:'1px solid rgba(99,102,241,.2)', borderRadius:8, padding:'.65rem .9rem', fontSize:'.78rem', color:'#A5B4FC', marginBottom:'.8rem' }}>
                        💡 {activePresetNote}
                      </div>
                    )}

                    <F label="Your Email Address (IMAP & SMTP username)">
                      <input className="form-control" type="email" value={emailConn.imap_user} onChange={e => setEmailConn({...emailConn, imap_user:e.target.value, smtp_user:e.target.value})} placeholder="support@yourcompany.com" />
                    </F>

                    <div style={{ display:'grid', gridTemplateColumns:'3fr 1fr', gap:'.5rem' }}>
                      <F label="IMAP Host (incoming mail)">
                        <input className="form-control" value={emailConn.imap_host} onChange={e => setEmailConn({...emailConn, imap_host:e.target.value})} placeholder="imap.yourcompany.com" />
                      </F>
                      <F label="Port">
                        <input className="form-control" value={emailConn.imap_port} onChange={e => setEmailConn({...emailConn, imap_port:e.target.value})} />
                      </F>
                    </div>
                    <F label="IMAP Password / App Password">
                      <input className="form-control" type="password" value={passes.imap} onChange={e => setPasses({...passes, imap:e.target.value})} placeholder="Leave blank to keep existing" />
                    </F>

                    <div style={{ display:'grid', gridTemplateColumns:'3fr 1fr', gap:'.5rem' }}>
                      <F label="SMTP Host (outgoing mail)">
                        <input className="form-control" value={emailConn.smtp_host} onChange={e => setEmailConn({...emailConn, smtp_host:e.target.value})} placeholder="smtp.yourcompany.com" />
                      </F>
                      <F label="Port">
                        <input className="form-control" value={emailConn.smtp_port} onChange={e => setEmailConn({...emailConn, smtp_port:e.target.value})} />
                      </F>
                    </div>
                    <F label="SMTP Password" hint="Usually same as IMAP password.">
                      <input className="form-control" type="password" value={passes.smtp} onChange={e => setPasses({...passes, smtp:e.target.value})} placeholder="Leave blank to use IMAP password" />
                    </F>

                    {testRes && (
                      <div style={{ padding:'.65rem .9rem', background: testRes.ok ? 'rgba(16,185,129,.1)':'rgba(239,68,68,.1)', border:`1px solid ${testRes.ok?'rgba(16,185,129,.3)':'rgba(239,68,68,.3)'}`, borderRadius:9, fontSize:'.82rem', color: testRes.ok?'#6EE7B7':'#FCA5A5', marginBottom:'.75rem' }}>
                        {testRes.ok ? '✅' : '❌'} {testRes.msg}
                      </div>
                    )}

                    <div style={{ display:'flex', gap:'.75rem' }}>
                      <button className="btn btn-outline" onClick={testConn} disabled={testing||!emailConn.imap_host||!emailConn.imap_user}>
                        {testing ? '⏳ Testing…' : '🔌 Test Connection'}
                      </button>
                      <button className="btn btn-primary" onClick={saveIMAP} disabled={saving==='imap'||!emailConn.imap_host||!emailConn.imap_user}>
                        {saving==='imap' ? '⏳ Saving…' : 'Save Connection'}
                      </button>
                    </div>
                  </div>
                )}
              </>
            )}
          </div>

          {/* ── AI Config ── */}
          <div className="card">
            <h3 style={{ marginBottom:'.5rem' }}>🤖 AI Configuration</h3>
            <p style={{ fontSize:'.82rem', color:'var(--sub)', marginBottom:'1.2rem' }}>
              Fine-tune how the AI behaves when replying to customers.
            </p>
            <F label="Custom Instructions" hint="Tell the AI what to say — or avoid. E.g. 'Always mention our 30-day return policy.'">
              <textarea className="form-control" rows={4} value={ai.ai_instructions} onChange={e => setAi({...ai, ai_instructions:e.target.value})} placeholder="e.g. Always greet customers by name. Never promise refunds without manager approval. Mention free shipping on orders over $50." />
            </F>
            <F label={`Auto-Send Threshold: ${ai.auto_send_threshold}%`} hint={`AI sends replies automatically when confidence is above ${ai.auto_send_threshold}%. Below this, replies go to the inbox for your review.`}>
              <input type="range" min={40} max={100} style={{ width:'100%', accentColor:'#7C3AED' }} value={ai.auto_send_threshold} onChange={e => setAi({...ai, auto_send_threshold:parseInt(e.target.value)})} />
              <div style={{ display:'flex', justifyContent:'space-between', fontSize:'.72rem', color:'var(--sub)', marginTop:'.2rem' }}>
                <span>40% — More auto-sends</span><span>100% — Always review first</span>
              </div>
            </F>
            <button className="btn btn-primary" onClick={saveAI} disabled={saving==='ai'}>
              {saving==='ai' ? '⏳ Saving…' : 'Save AI Config'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
