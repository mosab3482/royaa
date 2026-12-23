// src/pages/AuthModal.jsx — full-page auth (register · verify · sign in · reset password)
import { useState, useEffect, useRef } from 'react';
import { api } from '../api';
import { Icon, Logo, Field, Alert } from '../components/ui';

function AuthAside() {
  return (
    <aside className="auth-aside">
      <Logo />
      <div>
        <blockquote>“Our customers get thoughtful answers in seconds, and our team finally has time for the conversations that need us.”</blockquote>
        <p><span className="avatar">SA</span><b>Sara Amari<small>Customer Experience Lead</small></b></p>
      </div>
      <div className="auth-stats"><span><b>80%</b> less inbox time</span><span><b>3</b> languages built in</span></div>
    </aside>
  );
}

function CodeInputs({ value, onChange }) {
  const refs = useRef([]);
  const digits = Array.from({ length: 6 }, (_, i) => value[i] || '');

  function set(i, v) {
    const clean = v.replace(/\D/g, '');
    if (clean.length > 1) {               // paste
      const next = (value.slice(0, i) + clean).slice(0, 6);
      onChange(next);
      refs.current[Math.min(next.length, 5)]?.focus();
      return;
    }
    const arr = digits.slice(); arr[i] = clean;
    onChange(arr.join('').slice(0, 6));
    if (clean && i < 5) refs.current[i + 1]?.focus();
  }

  return (
    <div className="code-inputs">
      {digits.map((d, i) => (
        <input key={i} ref={el => (refs.current[i] = el)} inputMode="numeric" autoComplete="one-time-code"
          maxLength={6} value={d} autoFocus={i === 0} aria-label={`Digit ${i + 1}`}
          onChange={e => set(i, e.target.value)}
          onKeyDown={e => { if (e.key === 'Backspace' && !d && i > 0) refs.current[i - 1]?.focus(); }} />
      ))}
    </div>
  );
}

export default function AuthPage({ tab = 'register', onBack }) {
  const [form, setForm]     = useState({ name:'', email:'', password:'' });
  const [loading, setL]     = useState(false);
  const [error, setErr]     = useState('');
  const [success, setOk]    = useState('');
  const [view, setView]     = useState(tab);
  const [otp, setOtp]       = useState('');
  const [resetToken, setRT] = useState('');

  useEffect(() => { setView(tab); }, [tab]);

  function afterLogin(d) {
    const token = d.token || d.access_token;
    localStorage.setItem('token', token);
    localStorage.setItem('company', JSON.stringify(d.company || {}));
    window.location.reload();
  }

  async function run(fn) {
    setL(true); setErr('');
    try { await fn(); } catch (e) { setErr(e.message); }
    setL(false);
  }

  const handleGoogle = () => run(async () => {
    try {
      const d = await api('/oauth/google/authorize-social');
      if (d.auth_url) window.location.href = d.auth_url;
      else throw new Error('Could not initiate Google sign-in. Please try again.');
    } catch (e) {
      throw new Error(e.message?.startsWith('Could not') ? e.message : 'Google sign-in unavailable. Please use email/password.');
    }
  });

  const submitRegister = () => run(async () => {
    await api('/auth/register', { method:'POST', body: JSON.stringify(form) });
    go('otp');
  });

  const submitOtp = () => run(async () => {
    await api('/auth/verify-email', { method:'POST', body: JSON.stringify({ email:form.email, code:otp }) });
    const d = await api('/auth/login', { method:'POST', body: JSON.stringify({ email:form.email, password:form.password }) });
    afterLogin(d);
  });

  async function resendOtp() {
    setErr(''); setOk('');
    try {
      await api('/auth/resend-verification', { method:'POST', body: JSON.stringify({ email:form.email }) });
      setOk('New code sent to your email!');
    } catch(e) { setErr(e.message); }
  }

  const submitLogin = () => run(async () => {
    const d = await api('/auth/login', { method:'POST', body: JSON.stringify({ email:form.email, password:form.password }) });
    afterLogin(d);
  });

  const submitForgot = () => run(async () => {
    await api('/auth/forgot-password', { method:'POST', body: JSON.stringify({ email:form.email }) });
    go('forgot_otp');
    setOk('Reset code sent! Check your inbox.');
  });

  const submitForgotOtp = () => run(async () => {
    const d = await api('/auth/verify-reset-otp', { method:'POST', body: JSON.stringify({ email:form.email, code:otp }) });
    setRT(d.token);
    go('new_pass');
  });

  const submitNewPass = () => run(async () => {
    await api('/auth/reset-password', { method:'POST', body: JSON.stringify({ token:resetToken, new_password:form.password }) });
    go('login');
    setOk('Password reset! You can now sign in.');
  });

  function go(v) { setView(v); setErr(''); setOk(''); setOtp(''); }
  const upd = k => e => setForm({ ...form, [k]: e.target.value });

  // ── Code verification screens (signup + password reset) ──
  if (view === 'otp' || view === 'forgot_otp') {
    const reset = view === 'forgot_otp';
    return (
      <div className="auth-page"><AuthAside />
        <div className="auth-form">
          <button className="back" onClick={() => go(reset ? 'forgot' : 'register')}>← Back</button>
          <form className="auth-inner" onSubmit={e => { e.preventDefault(); reset ? submitForgotOtp() : submitOtp(); }}>
            <span className="auth-icon"><Icon name="send" /></span>
            <span className="kicker">CHECK YOUR INBOX</span>
            <h1>{reset ? 'Enter your reset code' : 'Verify your email'}</h1>
            <p>We sent a 6-digit code to <b>{form.email}</b>. It expires in 15 minutes.</p>
            <CodeInputs value={otp} onChange={setOtp} />
            <Alert>{error}</Alert>
            <Alert type="success">{success}</Alert>
            <button className="btn primary full" disabled={loading || otp.length < 6}>
              {loading ? 'Verifying…' : <>{reset ? 'Verify code' : 'Verify & continue'} <Icon name="arrow" size={17} /></>}
            </button>
            <p className="center">Didn’t receive it? <button type="button" className="text-btn" onClick={reset ? submitForgot : resendOtp}>Resend code</button></p>
          </form>
        </div>
      </div>
    );
  }

  // ── Forgot password: email + new password ──
  if (view === 'forgot' || view === 'new_pass') {
    const isNew = view === 'new_pass';
    return (
      <div className="auth-page"><AuthAside />
        <div className="auth-form">
          <button className="back" onClick={() => go('login')}>← Back to sign in</button>
          <form className="auth-inner" onSubmit={e => { e.preventDefault(); isNew ? submitNewPass() : submitForgot(); }}>
            <span className="auth-icon"><Icon name={isNew ? 'lock' : 'send'} /></span>
            <span className="kicker">{isNew ? 'ALMOST THERE' : 'RESET PASSWORD'}</span>
            <h1>{isNew ? 'Choose a new password' : 'Forgot your password?'}</h1>
            <p>{isNew ? 'Use at least 8 characters.' : 'Enter your account email and we’ll send you a reset code.'}</p>
            {isNew
              ? <Field label="New password"><input type="password" placeholder="At least 8 characters" minLength={8} value={form.password} onChange={upd('password')} required /></Field>
              : <Field label="Email address"><input type="email" placeholder="you@company.com" value={form.email} onChange={upd('email')} required /></Field>}
            <Alert>{error}</Alert>
            <button className="btn primary full" disabled={loading || (isNew ? form.password.length < 8 : !form.email)}>
              {loading ? 'Please wait…' : <>{isNew ? 'Set new password' : 'Send reset code'} <Icon name="arrow" size={17} /></>}
            </button>
          </form>
        </div>
      </div>
    );
  }

  // ── Register / sign in ──
  const signIn = view === 'login';
  return (
    <div className="auth-page"><AuthAside />
      <div className="auth-form">
        <button className="back" onClick={onBack}>← Back to home</button>
        <form className="auth-inner" onSubmit={e => { e.preventDefault(); signIn ? submitLogin() : submitRegister(); }}>
          <Logo />
          <h1>{signIn ? 'Welcome back.' : 'Create your workspace.'}</h1>
          <p>{signIn ? 'Sign in to keep your inbox moving.' : 'Start saving time with smarter customer replies.'}</p>
          <div className="tabs">
            <button type="button" className={!signIn ? 'active' : ''} onClick={() => go('register')}>Create account</button>
            <button type="button" className={signIn ? 'active' : ''} onClick={() => go('login')}>Sign in</button>
          </div>
          <button type="button" className="google-btn" onClick={handleGoogle} disabled={loading}><b>G</b> Continue with Google</button>
          <div className="or"><span />or continue with email<span /></div>
          {!signIn && <Field label="Company or full name"><input placeholder="Atlas Studio" value={form.name} onChange={upd('name')} required /></Field>}
          <Field label="Email address"><input type="email" placeholder="you@company.com" value={form.email} onChange={upd('email')} required /></Field>
          <Field label="Password"><input type="password" placeholder="At least 8 characters" value={form.password} onChange={upd('password')} required minLength={signIn ? undefined : 8} /></Field>
          {signIn && <button type="button" className="forgot" onClick={() => go('forgot')}>Forgot password?</button>}
          <Alert>{error}</Alert>
          <Alert type="success">{success}</Alert>
          <button className="btn primary full" disabled={loading}>
            {loading ? (signIn ? 'Signing in…' : 'Creating account…') : <>{signIn ? 'Sign in' : 'Create my account'} <Icon name="arrow" size={17} /></>}
          </button>
          {!signIn && <small className="terms">By continuing, you agree to Royaa’s <a href="/terms.html" target="_blank" rel="noreferrer">Terms of Service</a> and <a href="/privacy.html" target="_blank" rel="noreferrer">Privacy Policy</a>.</small>}
        </form>
      </div>
    </div>
  );
}
