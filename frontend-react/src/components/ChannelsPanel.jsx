// src/components/ChannelsPanel.jsx — connect WhatsApp, Messenger and Instagram
import { useCallback, useEffect, useState } from 'react';
import { api } from '../api';
import { Icon, Field, Loader, Status } from './ui';
import { loadFacebookSdk, runEmbeddedSignup, loginForPages } from '../lib/meta';

function Copy({ label, value, showToast }) {
  return (
    <div className="copy-field">
      <span>{label}</span>
      <code>{value}</code>
      <button type="button" onClick={() => { navigator.clipboard.writeText(value); showToast('Copied', 'success'); }} aria-label={`Copy ${label}`}><Icon name="copy" size={14} /></button>
    </div>
  );
}

function ChannelRow({ icon, title, sub, connected, children }) {
  return (
    <section className={`channel-card ${connected ? 'on' : ''}`}>
      <header>
        <span className={`channel-icon ${icon}`}><Icon name={icon} size={20} /></span>
        <p><b>{title}</b><small>{sub}</small></p>
        {connected && <Status code="active">Connected</Status>}
      </header>
      {children}
    </section>
  );
}

function ManualWhatsApp({ setup, onDone, showToast }) {
  const [creds, setCreds] = useState({ phone_number_id: '', access_token: '' });
  const [busy, setBusy] = useState(false);
  async function connect() {
    setBusy(true);
    try {
      await api('/whatsapp/connect', { method: 'POST', body: JSON.stringify(creds) });
      showToast('WhatsApp connected', 'success'); onDone();
    } catch (e) { showToast(e.message, 'error'); }
    setBusy(false);
  }
  return (
    <div className="manual-steps">
      <ol>
        <li><b>Create a Meta app.</b> On <a href="https://developers.facebook.com/apps" target="_blank" rel="noopener noreferrer">developers.facebook.com/apps</a> click <i>Create app</i>, choose <i>Business</i>, then add the <i>WhatsApp</i> product.</li>
        <li><b>Point Meta to Royaa.</b> In <i>WhatsApp → Configuration → Webhook</i> paste these two values, click <i>Verify and save</i>, then subscribe to <i>messages</i>.
          <Copy label="Callback URL" value={setup.webhook_url} showToast={showToast} />
          <Copy label="Verify token" value={setup.verify_token} showToast={showToast} />
        </li>
        <li><b>Get a permanent token.</b> In <a href="https://business.facebook.com/settings/system-users" target="_blank" rel="noopener noreferrer">Business settings → System users</a> add an admin user, assign your app, and generate a token with <i>whatsapp_business_messaging</i>.</li>
        <li><b>Paste and connect.</b> The Phone Number ID is under <i>WhatsApp → API Setup</i>.</li>
      </ol>
      <div className="form-grid">
        <Field label="Phone Number ID"><input value={creds.phone_number_id} onChange={e => setCreds({ ...creds, phone_number_id: e.target.value })} placeholder="123456789012345" inputMode="numeric" /></Field>
        <Field label="Permanent access token"><input type="password" autoComplete="new-password" value={creds.access_token} onChange={e => setCreds({ ...creds, access_token: e.target.value })} placeholder="EAA…" /></Field>
      </div>
      <button className="btn primary" onClick={connect} disabled={busy || !creds.phone_number_id.trim() || !creds.access_token.trim()}>{busy ? 'Checking with Meta…' : 'Connect WhatsApp'}</button>
    </div>
  );
}

export default function ChannelsPanel({ showToast, onNav }) {
  const [setup, setSetup] = useState(null);
  const [pin, setPin] = useState('');
  const [busy, setBusy] = useState('');
  const [manual, setManual] = useState(false);
  const [pages, setPages] = useState(null);

  const load = useCallback(() => api('/whatsapp/setup').then(setSetup).catch(e => showToast(e.message, 'error')), [showToast]);
  useEffect(() => { load(); }, [load]);

  async function fb() { return loadFacebookSdk(setup.meta_app_id, setup.graph_version); }

  async function oneClickWhatsApp() {
    setBusy('wa');
    try {
      const FB = await fb();
      const r = await runEmbeddedSignup(FB, setup.es_config_id);
      const res = await api('/whatsapp/embedded-signup', { method: 'POST', body: JSON.stringify({ ...r, pin }) });
      showToast(`WhatsApp connected${res.display_number ? ': ' + res.display_number : ''}`, 'success');
      setPin(''); load();
    } catch (e) { showToast(e.message, 'error'); }
    setBusy('');
  }

  async function connectPages() {
    setBusy('pages');
    try {
      const FB = await fb();
      const code = await loginForPages(FB, setup.pages_config_id);
      const d = await api('/whatsapp/pages', { method: 'POST', body: JSON.stringify({ code }) });
      if (d.pages.length === 1) await selectPage(d.pages[0].id); else setPages(d.pages);
    } catch (e) { showToast(e.message, 'error'); }
    setBusy('');
  }

  async function selectPage(page_id) {
    try {
      const r = await api('/whatsapp/pages/select', { method: 'POST', body: JSON.stringify({ page_id }) });
      showToast(r.instagram_username ? `Messenger and Instagram @${r.instagram_username} connected` : 'Messenger connected', 'success');
      setPages(null); load();
    } catch (e) { showToast(e.message, 'error'); }
  }

  async function disconnect(path, what) {
    if (!confirm(`Disconnect ${what}? Royaa will stop replying there.`)) return;
    try { await api(path, { method: 'DELETE' }); showToast(`${what} disconnected`, 'success'); load(); }
    catch (e) { showToast(e.message, 'error'); }
  }

  if (!setup) return <Loader />;
  const { whatsapp: wa, messenger: ms, instagram: ig } = setup;

  return (
    <>
      <div className="settings-head"><h2>Channels</h2><p>Every message from these channels gets an AI reply in the same inbox.</p></div>

      <ChannelRow icon="whatsapp" title="WhatsApp Business" connected={wa.connected}
        sub={wa.connected ? `${wa.display_number || 'Business number'} · Royaa is replying` : 'Your business number, answered 24/7'}>
        {!setup.plan_allowed ? (
          <div className="channel-upsell"><p>Included from the Starter plan ($9/month).</p><button className="btn primary" onClick={() => onNav('billing')}>See plans <Icon name="arrow" size={14} /></button></div>
        ) : wa.connected ? (
          <div className="split-actions"><button className="delete" onClick={() => disconnect('/whatsapp/disconnect', 'WhatsApp')}>Disconnect</button></div>
        ) : setup.embedded_signup && !manual ? (
          <div className="one-click">
            <p>Sign in with Facebook, pick or create your WhatsApp Business account, and verify your number. It takes about 3 minutes and needs no developer account.</p>
            <Field label="Choose a 6-digit PIN" hint="Protects your number's two-step verification. Keep it somewhere safe.">
              <input value={pin} onChange={e => setPin(e.target.value.replace(/\D/g, '').slice(0, 6))} inputMode="numeric" placeholder="••••••" />
            </Field>
            <div className="split-actions">
              <button className="btn primary" onClick={oneClickWhatsApp} disabled={busy === 'wa' || pin.length !== 6}><Icon name="whatsapp" size={15} /> {busy === 'wa' ? 'Connecting…' : 'Connect with Facebook'}</button>
              <button className="btn ghost" onClick={() => setManual(true)}>I already have a Meta app</button>
            </div>
          </div>
        ) : (
          <ManualWhatsApp setup={setup} onDone={load} showToast={showToast} />
        )}
      </ChannelRow>

      <ChannelRow icon="messenger" title="Messenger and Instagram" connected={ms.connected}
        sub={ms.connected ? `${ms.page_name}${ig.connected ? ' · @' + ig.username : ' · no Instagram account linked to this Page'}` : 'Reply to Facebook Page and Instagram Direct messages'}>
        {!setup.social_allowed ? (
          <div className="channel-upsell"><p>Included in the Pro plan ($24/month).</p><button className="btn primary" onClick={() => onNav('billing')}>See plans <Icon name="arrow" size={14} /></button></div>
        ) : ms.connected ? (
          <div className="split-actions"><button className="delete" onClick={() => disconnect('/whatsapp/pages', 'Messenger and Instagram')}>Disconnect</button></div>
        ) : !setup.pages_login ? (
          <p className="channel-soon">Not available yet. It turns on as soon as Royaa's Facebook connection is enabled.</p>
        ) : pages ? (
          <div className="page-pick">
            <p>Which Page should Royaa answer for?</p>
            {pages.map(p => (
              <button key={p.id} className="btn soft" onClick={() => selectPage(p.id)}>{p.name}{p.instagram_username && <small> · @{p.instagram_username}</small>}</button>
            ))}
          </div>
        ) : (
          <div className="one-click">
            <p>Sign in with Facebook and choose your Page. Its linked Instagram professional account is connected at the same time.</p>
            <button className="btn primary" onClick={connectPages} disabled={busy === 'pages'}><Icon name="messenger" size={15} /> {busy === 'pages' ? 'Connecting…' : 'Connect with Facebook'}</button>
          </div>
        )}
      </ChannelRow>
    </>
  );
}
