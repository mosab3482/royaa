// src/pages/Settings.jsx — workspace settings (Royaa redesign)
import { useEffect, useState } from 'react';
import { api, getCompany, logout } from '../api';
import { Field, Alert, Loader, Status } from '../components/ui';
import ChannelsPanel from '../components/ChannelsPanel';
import EmailConnect from '../components/EmailConnect';

const TONES = ['professional', 'friendly', 'formal'];
const LANGS = [['both', 'Auto-detect'], ['ar', 'Arabic'], ['en', 'English'], ['fr', 'French']];
const MODES = [
  [0,   'Full Auto',  'Sends every reply automatically, except sensitive or unanswerable messages, which go to you.'],
  [75,  'Smart Auto', 'Sends confident replies; queues the rest for your review.'],
  [100, 'Review All', 'You approve every message before it is sent.'],
];
const SECTIONS = ['Company profile', 'Email connection', 'Channels', 'AI configuration', 'Account'];
const PROVIDER = { google: 'Gmail · connected with Google', microsoft: 'Outlook · connected with Microsoft' };

export default function Settings({ showToast, onNav, onSummary }) {
  const [loaded,    setLoaded]   = useState(false);
  const [section,   setSection]  = useState('Company profile');
  const [profile,   setProfile]  = useState({ name: '', industry: '', tone: 'professional', default_language: 'ar', signature: '' });
  const [ai,        setAi]       = useState({ ai_instructions: '', auto_send_threshold: 80 });
  const [connected, setConnected]= useState(null);
  const [changing,  setChanging] = useState(false);
  const [saving,    setSaving]   = useState('');
  const [pw,        setPw]       = useState({ current_password: '', new_password: '' });
  const [delEmail,  setDelEmail] = useState('');

  useEffect(() => {
    api('/settings').then(d => {
      setProfile({ name: '', industry: '', tone: 'professional', default_language: 'ar', signature: '', ...(d.profile || {}) });
      const ec = d.email_connection || {};
      setAi({ ai_instructions: d.ai_config?.ai_instructions || '', auto_send_threshold: d.ai_config?.auto_send_threshold ?? 80 });
      if (ec.email_connected && ec.imap_user) setConnected({ email: ec.imap_user, host: ec.imap_host, provider: ec.oauth_provider, status: ec.status, error: ec.last_error });
      const want = new URLSearchParams(window.location.search).get('section');
      if (want && SECTIONS.includes(want)) setSection(want);
    }).catch(e => showToast('Failed to load settings: ' + e.message, 'error'))
      .finally(() => setLoaded(true));
  }, []);

  async function saveProfile() {
    setSaving('profile');
    try { await api('/settings/profile', { method: 'PUT', body: JSON.stringify(profile) }); showToast('Profile saved!', 'success'); }
    catch (e) { showToast('Failed to save profile: ' + e.message, 'error'); }
    setSaving('');
  }

  async function disconnect() {
    if (!confirm('Disconnect this email account? Royaa will stop reading and replying to it.')) return;
    try {
      await api('/oauth/disconnect', { method: 'DELETE' });
      setConnected(null); setChanging(false); onSummary?.();
      showToast('Email disconnected.', 'success');
    } catch (e) { showToast('Disconnect failed: ' + e.message, 'error'); }
  }

  async function saveAI() {
    setSaving('ai');
    try { await api('/settings/ai-config', { method: 'PUT', body: JSON.stringify(ai) }); showToast('AI configuration saved!', 'success'); }
    catch (e) { showToast('Save failed: ' + e.message, 'error'); }
    setSaving('');
  }

  async function changePassword() {
    setSaving('pw');
    try {
      const d = await api('/account/change-password', { method: 'POST', body: JSON.stringify(pw) });
      showToast(d.message || 'Password updated.', 'success'); setPw({ current_password: '', new_password: '' });
    } catch (e) { showToast(e.message, 'error'); }
    setSaving('');
  }

  async function deleteAccount() {
    if (!confirm('Delete your Royaa account permanently? Any subscription is cancelled, and your settings, files and message history are erased. This cannot be undone.')) return;
    setSaving('delete');
    try {
      await api('/account', { method: 'DELETE', body: JSON.stringify({ confirm_email: delEmail }) });
      logout();
    } catch (e) { showToast(e.message, 'error'); setSaving(''); }
  }

  const set = (k) => (e) => setProfile({ ...profile, [k]: e.target.value });
  const accountEmail = getCompany().email || '';

  return (
    <main className="page">
      <div className="page-title"><div><h1>Settings</h1><p>Manage your business and Royaa preferences.</p></div></div>
      <div className="settings-layout">
        <aside>
          {SECTIONS.map(x => (
            <button key={x} className={section === x ? 'active' : ''} onClick={() => setSection(x)}>
              {x}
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
                <p>{connected && !changing ? 'Royaa checks this inbox every minute and replies from it.' : 'Connect the inbox your customers write to. Royaa reads new messages and replies from that address.'}</p>
              </div>
              {connected && !changing ? <>
                <div className={`connected ${connected.status === 'error' ? 'is-error' : ''}`}>
                  <span className="active-dot" />
                  <p><b>{connected.email}</b><small>{PROVIDER[connected.provider] || `${connected.host} · app password`}</small></p>
                  <Status code={connected.status === 'error' ? 'failed' : 'active'}>{connected.status === 'error' ? 'Needs attention' : 'Connected'}</Status>
                </div>
                {connected.status === 'error' && <Alert>{connected.error || 'Royaa couldn’t sign in to this inbox.'} Reconnect below to fix it.</Alert>}
                <div className="split-actions">
                  <button className={`btn ${connected.status === 'error' ? 'primary' : 'soft'}`} onClick={() => setChanging(true)}>{connected.status === 'error' ? 'Reconnect' : 'Use a different inbox'}</button>
                  <button className="delete" onClick={disconnect}>Disconnect</button>
                </div>
              </> : <>
                <EmailConnect showToast={showToast} onSaved={c => { setConnected({ ...c, provider: null, status: 'ok' }); setChanging(false); onSummary?.(); }} />
                {changing && <button className="link-btn" onClick={() => setChanging(false)}>Keep the current inbox</button>}
              </>}
            </>}

            {section === 'AI configuration' && <>
              <div className="settings-head"><h2>AI configuration</h2><p>Control how Royaa creates and sends replies.</p></div>
              <Field label="Custom instructions" hint="Rules the AI always follows, for example what it must never promise.">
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

            {section === 'Channels' && <ChannelsPanel showToast={showToast} onNav={onNav} />}

            {section === 'Account' && <>
              <div className="settings-head"><h2>Account</h2><p>Sign-in details for {accountEmail || 'this workspace'}.</p></div>
              <h3 className="settings-sub">Change password</h3>
              <div className="form-grid even">
                <Field label="Current password" hint="Leave empty if you signed up with Google or Microsoft."><input type="password" autoComplete="current-password" value={pw.current_password} onChange={e => setPw({ ...pw, current_password: e.target.value })} /></Field>
                <Field label="New password" hint="At least 8 characters."><input type="password" autoComplete="new-password" value={pw.new_password} onChange={e => setPw({ ...pw, new_password: e.target.value })} /></Field>
              </div>
              <button className="btn primary" onClick={changePassword} disabled={saving === 'pw' || pw.new_password.length < 8}>{saving === 'pw' ? 'Updating…' : 'Update password'}</button>

              <div className="danger-zone">
                <h3 className="settings-sub">Delete account</h3>
                <p>Cancels any subscription immediately and permanently erases your workspace: settings, knowledge files, channels and message history. To keep your data and just stop paying, cancel your plan in <button className="link-btn" onClick={() => onNav('billing')}>Billing</button> instead.</p>
                <Field label={`Type ${accountEmail || 'your account email'} to confirm`}><input value={delEmail} onChange={e => setDelEmail(e.target.value)} autoComplete="off" /></Field>
                <button className="btn danger-soft" onClick={deleteAccount} disabled={saving === 'delete' || !delEmail || delEmail.trim().toLowerCase() !== accountEmail.toLowerCase()}>{saving === 'delete' ? 'Deleting…' : 'Delete my account'}</button>
              </div>
            </>}
          </>}
        </section>
      </div>
    </main>
  );
}
