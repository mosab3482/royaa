// src/pages/AuthModal.jsx
import { useState, useEffect } from 'react';
import { api } from '../api';

const inp = {
  width:'100%', padding:'.75rem 1rem', background:'rgba(255,255,255,.06)',
  border:'1.5px solid rgba(167,139,250,.2)', borderRadius:10, color:'#E2E8F0',
  fontSize:'.92rem', boxSizing:'border-box', outline:'none',
};
const primaryBtn = (loading) => ({
  width:'100%', padding:'.85rem', borderRadius:10, border:'none',
  cursor: loading ? 'not-allowed':'pointer', fontWeight:700, fontSize:'.95rem',
  background: loading ? 'rgba(124,58,237,.5)':'linear-gradient(135deg,#7C3AED,#4F46E5)',
  color:'#fff', boxShadow:'0 4px 16px rgba(124,58,237,.35)',
});

export default function AuthModal({ tab, onTabChange, onClose }) {
  const [form, setForm]         = useState({ name:'', email:'', password:'' });
  const [loading, setL]         = useState(false);
  const [error, setErr]         = useState('');
  const [success, setOk]        = useState('');
  const [view, setView]         = useState(tab);
  const [otp, setOtp]           = useState('');
  const [resetToken, setRT]     = useState('');
  // Track which OAuth providers are configured on the server
  const [googleEnabled, setGoogleEnabled] = useState(false);

  useEffect(() => { setView(tab); }, [tab]);

  // Check server-side OAuth availability on mount
  useEffect(() => {
    api('/oauth/providers')
      .then(d => setGoogleEnabled(!!d?.google?.configured))
      .catch(() => setGoogleEnabled(false));
  }, []);

  /** Save token + company, reload so App.jsx picks up auth state */
  function afterLogin(d) {
    const token = d.token || d.access_token;
    localStorage.setItem('token', token);
    localStorage.setItem('company', JSON.stringify(d.company || {}));
    window.location.reload();
  }

  async function handleGoogle() {
    setL(true); setErr('');
    try {
      const d = await api('/oauth/google/authorize-social');
      if (d.auth_url) window.location.href = d.auth_url;
      else setErr('Google sign-in not configured on this server.');
    } catch { setErr('Google sign-in unavailable. Use email/password instead.'); }
    setL(false);
  }

  // ── Register → sends OTP → shows OTP screen ──
  async function submitRegister() {
    setL(true); setErr('');
    try {
      await api('/auth/register', { method:'POST', body: JSON.stringify({ name:form.name, email:form.email, password:form.password }) });
      setView('otp'); // show OTP input
    } catch(e) { setErr(e.message); }
    setL(false);
  }

  // ── Verify OTP (registration) → then login ──
  async function submitOtp() {
    setL(true); setErr('');
    try {
      await api('/auth/verify-email', { method:'POST', body: JSON.stringify({ email:form.email, code:otp }) });
      const d = await api('/auth/login', { method:'POST', body: JSON.stringify({ email:form.email, password:form.password }) });
      afterLogin(d);
    } catch(e) { setErr(e.message); }
    setL(false);
  }

  // ── Resend OTP ──
  async function resendOtp() {
    setErr(''); setOk('');
    try {
      await api('/auth/resend-verification', { method:'POST', body: JSON.stringify({ email:form.email }) });
      setOk('New code sent to your email!');
    } catch(e) { setErr(e.message); }
  }

  // ── Login ──
  async function submitLogin() {
    setL(true); setErr('');
    try {
      const d = await api('/auth/login', { method:'POST', body: JSON.stringify({ email:form.email, password:form.password }) });
      afterLogin(d);
    } catch(e) { setErr(e.message); }
    setL(false);
  }

  // ── Forgot password → send OTP ──
  async function submitForgot() {
    setL(true); setErr('');
    try {
      await api('/auth/forgot-password', { method:'POST', body: JSON.stringify({ email:form.email }) });
      setView('forgot_otp');
      setOk('Reset code sent! Check your inbox.');
    } catch(e) { setErr(e.message); }
    setL(false);
  }

  // ── Verify reset OTP → get token ──
  async function submitForgotOtp() {
    setL(true); setErr('');
    try {
      const d = await api('/auth/verify-reset-otp', { method:'POST', body: JSON.stringify({ email:form.email, code:otp }) });
      setRT(d.token);
      setView('new_pass');
      setOk('');
    } catch(e) { setErr(e.message); }
    setL(false);
  }

  // ── Set new password ──
  async function submitNewPass() {
    setL(true); setErr('');
    try {
      await api('/auth/reset-password', { method:'POST', body: JSON.stringify({ token:resetToken, new_password:form.password }) });
      setOk('✅ Password reset! You can now sign in.');
      setView('login'); setOk('');
    } catch(e) { setErr(e.message); }
    setL(false);
  }

  function go(v) { setView(v); setErr(''); setOk(''); setOtp(''); }

  return (
    <div>
      {/* Logo */}
      <div style={{ textAlign:'center', marginBottom:'1.8rem' }}>
        <div style={{ display:'inline-flex', alignItems:'center', gap:'.5rem', fontWeight:800, fontSize:'1.5rem', color:'#A78BFA' }}>
          <span style={{ background:'linear-gradient(135deg,#7C3AED,#4F46E5)', borderRadius:9, width:34, height:34, display:'flex', alignItems:'center', justifyContent:'center', fontSize:'1rem' }}>✦</span>
          Royaa
        </div>
        <p style={{ color:'#64748B', fontSize:'.87rem', marginTop:'.4rem' }}>
          {view==='otp'       ? 'Enter the code we emailed you'
          : view==='forgot'   ? 'Reset your password'
          : view==='forgot_otp' ? 'Enter the reset code'
          : view==='new_pass' ? 'Choose a new password'
          : 'AI-Powered Email Automation'}
        </p>
      </div>

      {/* Tabs (only login/register) */}
      {(view==='login'||view==='register') && (
        <div style={{ display:'flex', background:'rgba(255,255,255,.05)', borderRadius:12, padding:'.3rem', marginBottom:'1.6rem' }}>
          {[['register','Create Account'],['login','Sign In']].map(([t,l]) => (
            <button key={t} onClick={() => { go(t); onTabChange(t); }}
              style={{ flex:1, padding:'.65rem', border:'none', borderRadius:9, cursor:'pointer', fontWeight:700, fontSize:'.88rem',
                background: view===t ? 'linear-gradient(135deg,#7C3AED,#4F46E5)' : 'none',
                color: view===t ? '#fff' : '#64748B',
              }}>
              {l}
            </button>
          ))}
        </div>
      )}

      {/* Google OAuth — only shown if server has Google credentials configured */}
      {(view==='login'||view==='register') && googleEnabled && (
        <div style={{ marginBottom:'1.2rem' }}>
          <button style={{ width:'100%', padding:'.78rem', borderRadius:10, cursor:'pointer', border:'1.5px solid rgba(255,255,255,.12)', background:'rgba(255,255,255,.06)', color:'#E2E8F0', fontWeight:600, fontSize:'.9rem', display:'flex', alignItems:'center', justifyContent:'center', gap:'.65rem' }}
            onClick={handleGoogle} disabled={loading}>
            <img src="https://www.gstatic.com/firebasejs/ui/2.0.0/images/auth/google.svg" height={18} alt="G" />
            Continue with Google
          </button>
          <div style={{ display:'flex', alignItems:'center', gap:'.8rem', margin:'1rem 0' }}>
            <div style={{ flex:1, height:1, background:'rgba(255,255,255,.08)' }} />
            <span style={{ color:'#334155', fontSize:'.8rem' }}>or continue with email</span>
            <div style={{ flex:1, height:1, background:'rgba(255,255,255,.08)' }} />
          </div>
        </div>
      )}

      {/* ── OTP screen (registration) ── */}
      {view==='otp' && (
        <div style={{ display:'flex', flexDirection:'column', gap:'1rem' }}>
          <div style={{ background:'rgba(99,102,241,.1)', border:'1px solid rgba(99,102,241,.25)', borderRadius:10, padding:'.9rem 1rem', fontSize:'.83rem', color:'#A5B4FC', lineHeight:1.65 }}>
            📧 We sent a 6-digit verification code to <strong>{form.email}</strong>. Enter it below to activate your account.
          </div>
          <input style={{ ...inp, fontSize:'1.5rem', letterSpacing:'.3em', textAlign:'center', fontWeight:700 }}
            placeholder="000000" maxLength={6} value={otp} onChange={e => setOtp(e.target.value.replace(/\D/g,''))} autoFocus />
          {error && <div style={{ background:'rgba(239,68,68,.1)', border:'1px solid rgba(239,68,68,.3)', borderRadius:9, padding:'.7rem 1rem', fontSize:'.85rem', color:'#FCA5A5' }}>⚠️ {error}</div>}
          {success && <div style={{ background:'rgba(16,185,129,.1)', border:'1px solid rgba(16,185,129,.3)', borderRadius:9, padding:'.7rem 1rem', fontSize:'.85rem', color:'#34D399' }}>{success}</div>}
          <button style={primaryBtn(loading||otp.length<6)} disabled={loading||otp.length<6} onClick={submitOtp}>
            {loading ? '⏳ Verifying…' : '✅ Verify & Enter Dashboard'}
          </button>
          <button type="button" onClick={resendOtp} style={{ background:'none', border:'none', color:'#64748B', cursor:'pointer', fontSize:'.85rem' }}>
            Didn't receive it? Resend code
          </button>
          <button type="button" onClick={() => go('register')} style={{ background:'none', border:'none', color:'#475569', cursor:'pointer', fontSize:'.8rem' }}>
            ← Back
          </button>
        </div>
      )}

      {/* ── Register form ── */}
      {view==='register' && (
        <form onSubmit={e => { e.preventDefault(); submitRegister(); }} style={{ display:'flex', flexDirection:'column', gap:'1rem' }}>
          <div>
            <label style={{ display:'block', fontSize:'.82rem', fontWeight:600, color:'#94A3B8', marginBottom:'.4rem' }}>Company / Full Name</label>
            <input style={inp} placeholder="Acme Solutions" value={form.name} onChange={e => setForm({...form, name:e.target.value})} required />
          </div>
          <div>
            <label style={{ display:'block', fontSize:'.82rem', fontWeight:600, color:'#94A3B8', marginBottom:'.4rem' }}>Email Address</label>
            <input style={inp} type="email" placeholder="you@company.com" value={form.email} onChange={e => setForm({...form, email:e.target.value})} required />
          </div>
          <div>
            <label style={{ display:'block', fontSize:'.82rem', fontWeight:600, color:'#94A3B8', marginBottom:'.4rem' }}>Password</label>
            <input style={inp} type="password" placeholder="••••••••" value={form.password} onChange={e => setForm({...form, password:e.target.value})} required minLength={8} />
          </div>
          {error && <div style={{ background:'rgba(239,68,68,.1)', border:'1px solid rgba(239,68,68,.3)', borderRadius:9, padding:'.7rem 1rem', fontSize:'.85rem', color:'#FCA5A5' }}>⚠️ {error}</div>}
          <button type="submit" disabled={loading} style={primaryBtn(loading)}>
            {loading ? '⏳ Creating account…' : '🚀 Create Free Account'}
          </button>
          <p style={{ textAlign:'center', fontSize:'.79rem', color:'#334155', marginTop:'.2rem' }}>By registering you agree to our Terms & Privacy Policy.</p>
        </form>
      )}

      {/* ── Login form ── */}
      {view==='login' && (
        <form onSubmit={e => { e.preventDefault(); submitLogin(); }} style={{ display:'flex', flexDirection:'column', gap:'1rem' }}>
          <div>
            <label style={{ display:'block', fontSize:'.82rem', fontWeight:600, color:'#94A3B8', marginBottom:'.4rem' }}>Email Address</label>
            <input style={inp} type="email" placeholder="you@company.com" value={form.email} onChange={e => setForm({...form, email:e.target.value})} required />
          </div>
          <div>
            <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', marginBottom:'.4rem' }}>
              <label style={{ fontSize:'.82rem', fontWeight:600, color:'#94A3B8' }}>Password</label>
              <span onClick={() => go('forgot')} style={{ fontSize:'.8rem', color:'#A78BFA', cursor:'pointer', textDecoration:'underline' }}>Forgot password?</span>
            </div>
            <input style={inp} type="password" placeholder="••••••••" value={form.password} onChange={e => setForm({...form, password:e.target.value})} required />
          </div>
          {error && <div style={{ background:'rgba(239,68,68,.1)', border:'1px solid rgba(239,68,68,.3)', borderRadius:9, padding:'.7rem 1rem', fontSize:'.85rem', color:'#FCA5A5' }}>⚠️ {error}</div>}
          <button type="submit" disabled={loading} style={primaryBtn(loading)}>
            {loading ? '⏳ Signing in…' : '→ Sign In to Dashboard'}
          </button>
        </form>
      )}

      {/* ── Forgot password: step 1 — email ── */}
      {view==='forgot' && (
        <div style={{ display:'flex', flexDirection:'column', gap:'1rem' }}>
          <div style={{ fontSize:'.85rem', color:'#64748B' }}>Enter your account email and we'll send you a reset code.</div>
          <div>
            <label style={{ display:'block', fontSize:'.82rem', fontWeight:600, color:'#94A3B8', marginBottom:'.4rem' }}>Email Address</label>
            <input style={inp} type="email" placeholder="you@company.com" value={form.email} onChange={e => setForm({...form, email:e.target.value})} />
          </div>
          {error && <div style={{ background:'rgba(239,68,68,.1)', border:'1px solid rgba(239,68,68,.3)', borderRadius:9, padding:'.7rem 1rem', fontSize:'.85rem', color:'#FCA5A5' }}>⚠️ {error}</div>}
          <button style={primaryBtn(loading)} disabled={loading||!form.email} onClick={submitForgot}>
            {loading ? '⏳ Sending…' : '📧 Send Reset Code'}
          </button>
          <button type="button" onClick={() => go('login')} style={{ background:'none', border:'none', color:'#64748B', cursor:'pointer', fontSize:'.88rem' }}>← Back to Sign In</button>
        </div>
      )}

      {/* ── Forgot password: step 2 — OTP ── */}
      {view==='forgot_otp' && (
        <div style={{ display:'flex', flexDirection:'column', gap:'1rem' }}>
          <div style={{ background:'rgba(99,102,241,.1)', border:'1px solid rgba(99,102,241,.25)', borderRadius:10, padding:'.9rem 1rem', fontSize:'.83rem', color:'#A5B4FC' }}>
            📧 A 6-digit code was sent to <strong>{form.email}</strong>. Expires in 15 minutes.
          </div>
          <input style={{ ...inp, fontSize:'1.5rem', letterSpacing:'.3em', textAlign:'center', fontWeight:700 }}
            placeholder="000000" maxLength={6} value={otp} onChange={e => setOtp(e.target.value.replace(/\D/g,''))} autoFocus />
          {error && <div style={{ background:'rgba(239,68,68,.1)', border:'1px solid rgba(239,68,68,.3)', borderRadius:9, padding:'.7rem 1rem', fontSize:'.85rem', color:'#FCA5A5' }}>⚠️ {error}</div>}
          <button style={primaryBtn(loading||otp.length<6)} disabled={loading||otp.length<6} onClick={submitForgotOtp}>
            {loading ? '⏳ Verifying…' : 'Verify Code →'}
          </button>
          <button type="button" onClick={() => go('forgot')} style={{ background:'none', border:'none', color:'#64748B', cursor:'pointer', fontSize:'.85rem' }}>← Resend code</button>
        </div>
      )}

      {/* ── Forgot password: step 3 — new password ── */}
      {view==='new_pass' && (
        <div style={{ display:'flex', flexDirection:'column', gap:'1rem' }}>
          <div style={{ fontSize:'.85rem', color:'#64748B' }}>Choose a new password (min 8 characters).</div>
          <div>
            <label style={{ display:'block', fontSize:'.82rem', fontWeight:600, color:'#94A3B8', marginBottom:'.4rem' }}>New Password</label>
            <input style={inp} type="password" placeholder="••••••••" value={form.password} onChange={e => setForm({...form, password:e.target.value})} minLength={8} />
          </div>
          {error && <div style={{ background:'rgba(239,68,68,.1)', border:'1px solid rgba(239,68,68,.3)', borderRadius:9, padding:'.7rem 1rem', fontSize:'.85rem', color:'#FCA5A5' }}>⚠️ {error}</div>}
          {success && <div style={{ background:'rgba(16,185,129,.1)', border:'1px solid rgba(16,185,129,.3)', borderRadius:9, padding:'.7rem 1rem', fontSize:'.85rem', color:'#34D399' }}>{success}</div>}
          <button style={primaryBtn(loading||form.password.length<8)} disabled={loading||form.password.length<8} onClick={submitNewPass}>
            {loading ? '⏳ Saving…' : '🔐 Set New Password'}
          </button>
        </div>
      )}
    </div>
  );
}
