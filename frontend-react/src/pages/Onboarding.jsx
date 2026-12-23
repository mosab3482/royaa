// src/pages/Onboarding.jsx — 4-step setup wizard (Royaa redesign)
import { useState } from 'react';
import { api, getCompany } from '../api';
import { Icon, Logo, Field, Alert } from '../components/ui';
import EmailConnect from '../components/EmailConnect';

const TONES = ['professional', 'friendly', 'formal'];
const LANGS = [['both', 'Auto-detect'], ['ar', 'Arabic'], ['en', 'English'], ['fr', 'French']];


const STEP_LABELS = ['Welcome', 'Your business', 'Connect email', 'You’re ready'];

export default function Onboarding({ company, onDone }) {
  const [step,    setStep]    = useState(1);
  const [saving,  setSaving]  = useState(false);
  const [err,     setErr]     = useState('');
  const [profile, setProfile] = useState({ name: company?.name || '', industry: '', tone: 'professional', default_language: 'both', signature: '' });
  async function saveProfile() {
    setSaving(true); setErr('');
    try { await api('/settings/profile', { method: 'PUT', body: JSON.stringify(profile) }); setStep(3); }
    catch (e) { setErr(e.message); }
    setSaving(false);
  }

  // Google/Microsoft leave the page; mark setup done first so the user lands on the dashboard when they return.
  async function beforeOAuth() {
    await api('/settings/complete-onboarding', { method: 'POST' }).catch(() => {});
    localStorage.setItem('company', JSON.stringify({ ...getCompany(), onboarding_complete: true }));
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
          <p>Royaa reads new customer emails and replies from this address. You can add WhatsApp, Messenger and Instagram later in Settings.</p>
          <EmailConnect beforeOAuth={beforeOAuth} onSaved={() => go(4)} />
          <Alert>{err}</Alert>
          <button className="onboard-back" style={{ marginBottom: 0 }} onClick={() => go(4)}>Skip for now. I’ll connect a channel later.</button>
        </>}

        {step === 4 && <>
          <div className="ready-check"><Icon name="check" size={36} /></div>
          <span className="kicker">YOU’RE ALL SET</span>
          <h1>Your calmer inbox starts now.</h1>
          <p>Royaa is ready to help. Here are three good places to begin.</p>
          <div className="next-steps">
            {[['upload', 'Add your business knowledge', 'Prices, hours, policies and FAQs, so replies are specific.'], ['spark', 'Try the AI on a real question', 'See a reply before any customer does.'], ['inbox', 'Approve your first reply', 'Check the draft, edit if needed, and send.']].map((x, i) => (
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
