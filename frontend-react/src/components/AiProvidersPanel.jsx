// src/components/AiProvidersPanel.jsx — Admin: choose and configure AI providers
import { useEffect, useState } from 'react';
import { Field, Icon } from './ui';

const fmt = n => (n == null ? '—' : Number(n).toLocaleString());

function ProviderCard({ p, api, onSaved, showToast, isActive, isFallback }) {
  const [model, setModel] = useState(p.model);
  const [budget, setBudget] = useState(p.kb_budget);
  const [key, setKey] = useState('');
  const [models, setModels] = useState(p.suggested_models);
  const [busy, setBusy] = useState('');
  const [test, setTest] = useState(null);

  async function save(extra = {}) {
    setBusy('save');
    try {
      const d = await api('/ai-settings', { method: 'PUT', body: JSON.stringify({ providers: { [p.id]: { model, kb_budget: Number(budget), api_key: key || null, ...extra } } }) });
      setKey(''); onSaved(d); showToast(d.warning || `${p.label} saved`, d.warning ? 'error' : 'success');
    } catch (e) { showToast(e.message, 'error'); }
    setBusy('');
  }

  async function loadModels() {
    setBusy('models');
    try { const d = await api(`/ai-settings/${p.id}/models`); setModels([...new Set([...p.suggested_models, ...d.models])]); showToast(`${d.models.length} models loaded`); }
    catch (e) { showToast(e.message, 'error'); }
    setBusy('');
  }

  async function runTest() {
    setBusy('test'); setTest(null);
    try { setTest(await api('/ai-settings/test', { method: 'POST', body: JSON.stringify({ provider: p.id }) })); }
    catch (e) { setTest({ ok: false, error: e.message }); }
    setBusy('');
  }

  const s = p.stats;
  return (
    <article className={`ai-provider card${isActive ? ' is-active' : ''}`}>
      <header>
        <div>
          <h3>{p.label}</h3>
          <span className={`ai-tier ${p.tier}`}>{p.tier === 'free' ? 'Free tier' : 'Paid · low cost'}</span>
          {isActive && <span className="ai-role">Active</span>}
          {isFallback && <span className="ai-role fb">Fallback</span>}
        </div>
        <span className={`ai-key ${p.key_set ? 'ok' : ''}`}>
          <Icon name={p.key_set ? 'check' : 'lock'} size={14} />
          {p.key_set ? (p.key_source === 'env' ? 'Key from .env' : 'Key saved') : 'No key'}
        </span>
      </header>
      <p className="ai-note">{p.note}</p>

      <Field label="API key" hint={<>Stored encrypted and never shown again. <a href={p.key_url} target="_blank" rel="noreferrer">Get a key <Icon name="external" size={11} /></a></>}>
        <input type="password" autoComplete="off" value={key} onChange={e => setKey(e.target.value)} placeholder={p.key_set ? 'Leave blank to keep the current key' : 'Paste the API key'} />
      </Field>

      <div className="form-grid">
        <Field label="Model" hint={`Default: ${p.default_model}`}>
          <input list={`models-${p.id}`} value={model} onChange={e => setModel(e.target.value)} />
          <datalist id={`models-${p.id}`}>{models.map(m => <option key={m} value={m} />)}</datalist>
        </Field>
        <Field label="Knowledge budget (characters)" hint="Bigger knowledge bases are cut to the most relevant passages.">
          <input type="number" min={2000} max={80000} step={1000} value={budget} onChange={e => setBudget(e.target.value)} />
        </Field>
      </div>

      {s && (
        <p className="ai-stats">
          Since restart: {fmt(s.calls)} calls · {fmt(s.failures)} failed · avg {s.avg_latency_ms ? `${(s.avg_latency_ms / 1000).toFixed(1)} s` : '—'} · {fmt(s.input_tokens)} in ({fmt(s.cached_tokens)} cached) / {fmt(s.output_tokens)} out tokens
          {s.last_error && <><br /><span className="ai-err">Last error: {s.last_error}</span></>}
        </p>
      )}

      {test && (
        <div className={`ai-test ${test.ok ? 'ok' : 'bad'}`}>
          {test.ok ? <>
            <b>Working · {test.model} · {(test.latency_ms / 1000).toFixed(1)} s</b>
            <p className="dir-rtl">{test.sample?.ar}</p>
            <p>{test.sample?.en}</p>
          </> : <><b>Test failed</b><p>{test.error}</p></>}
        </div>
      )}

      <div className="split-actions">
        <button className="btn primary" onClick={() => save()} disabled={!!busy}>{busy === 'save' ? 'Saving…' : 'Save'}</button>
        <button className="btn light" onClick={runTest} disabled={!!busy || !p.key_set}>{busy === 'test' ? 'Testing…' : 'Test'}</button>
        <button className="btn ghost" onClick={loadModels} disabled={!!busy || !p.key_set}>{busy === 'models' ? 'Loading…' : 'Load models'}</button>
        {p.key_source === 'console' && <button className="btn ghost" onClick={() => window.confirm(`Remove the saved ${p.label} key?`) && save({ clear_key: true, api_key: null })} disabled={!!busy}>Remove key</button>}
      </div>
    </article>
  );
}

export default function AiProvidersPanel({ api, showToast }) {
  const [data, setData] = useState(null);
  const [active, setActive] = useState('');
  const [fallback, setFallback] = useState('');
  const [saving, setSaving] = useState(false);

  function apply(d) { setData(d); setActive(d.active_provider); setFallback(d.fallback_provider || ''); }
  useEffect(() => { api('/ai-settings').then(apply).catch(e => showToast(e.message, 'error')); }, [api, showToast]);

  async function saveRouting(e) {
    e.preventDefault(); setSaving(true);
    try {
      const d = await api('/ai-settings', { method: 'PUT', body: JSON.stringify({ active_provider: active, fallback_provider: fallback }) });
      apply(d); showToast(d.warning || 'AI routing saved', d.warning ? 'error' : 'success');
    } catch (err) { showToast(err.message, 'error'); }
    setSaving(false);
  }

  if (!data) return <div className="loader"><span className="spinner" />Loading…</div>;
  const label = id => data.providers.find(p => p.id === id)?.label;

  return (
    <div className="ai-panel">
      <section className="settings-card card">
        <div className="settings-head">
          <h2>Reply engine</h2>
          <p>Every email and WhatsApp reply uses the active provider. If it fails or hits a rate limit, Royaa retries once on the fallback provider. If both fail, the message waits for a person and nothing is sent. Admins get an email and a banner when the active provider fails 3 times in a row.</p>
        </div>
        <form onSubmit={saveRouting} className="form-grid">
          <Field label="Active provider">
            <select value={active} onChange={e => setActive(e.target.value)}>
              {data.providers.map(p => <option key={p.id} value={p.id}>{p.label} · {p.model}{p.key_set ? '' : ' (no key)'}</option>)}
            </select>
          </Field>
          <Field label="Fallback provider">
            <select value={fallback} onChange={e => setFallback(e.target.value)}>
              <option value="">None</option>
              {data.providers.filter(p => p.id !== active).map(p => <option key={p.id} value={p.id}>{p.label} · {p.model}{p.key_set ? '' : ' (no key)'}</option>)}
            </select>
          </Field>
          <div className="split-actions" style={{ gridColumn: '1 / -1', marginTop: 4 }}>
            <button className="btn primary" disabled={saving}>{saving ? 'Saving…' : 'Save routing'}</button>
            <small className="muted">Now: {label(data.active_provider)}{data.fallback_provider ? ` → ${label(data.fallback_provider)}` : ''}</small>
          </div>
        </form>
      </section>

      <div className="ai-grid">
        {data.providers.map(p => (
          <ProviderCard key={`${p.id}:${p.model}:${p.kb_budget}`} p={p} api={api} onSaved={apply} showToast={showToast}
            isActive={p.id === data.active_provider} isFallback={p.id === data.fallback_provider} />
        ))}
      </div>
    </div>
  );
}
