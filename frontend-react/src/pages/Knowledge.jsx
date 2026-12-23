// src/pages/Knowledge.jsx — knowledge base (Royaa redesign)
import { useEffect, useRef, useState } from 'react';
import { api, uploadFile } from '../api';
import { Icon, Loader } from '../components/ui';
import TryAI from '../components/TryAI';

const TYPE_CLASS = { pdf: 'f0', xlsx: 'f1', xls: 'f1', docx: 'f2', doc: 'f2', txt: 'f3' };

function fmtSize(bytes = 0) {
  if (bytes >= 1024 * 1024) return (bytes / 1024 / 1024).toFixed(1) + ' MB';
  return Math.max(1, Math.round(bytes / 1024)) + ' KB';
}

export default function Knowledge({ showToast, onNav, onSummary }) {
  const [files, setFiles] = useState(null);
  const [meta, setMeta] = useState({ total_files: 0, total_size_bytes: 0 });
  const [ai, setAi] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [preview, setPreview] = useState(null);
  const inputRef = useRef(null);

  async function load() {
    try {
      const d = await api('/knowledge-base');
      setFiles(d.files || []); setMeta(d);
    } catch (e) { setFiles([]); showToast('Failed to load files: ' + e.message, 'error'); }
    try { setAi(await api('/ai/kb-debug')); } catch { setAi(null); }
  }
  useEffect(() => { load(); }, []);

  async function upload(list) {
    const arr = Array.from(list || []);
    if (!arr.length) return;
    setUploading(true);
    let ok = 0;
    for (const f of arr) {
      try {
        const fd = new FormData(); fd.append('file', f);
        await uploadFile('/knowledge-base/upload', fd);
        ok++;
      } catch (err) { showToast(`${f.name}: ${err.message}`, 'error'); }
    }
    setUploading(false);
    if (inputRef.current) inputRef.current.value = '';
    if (ok) showToast(`${ok} file${ok === 1 ? '' : 's'} uploaded — AI knowledge updated!`, 'success');
    load();
  }

  async function remove(id, name) {
    if (!confirm(`Delete "${name}"? Royaa will stop using it in replies.`)) return;
    try {
      await api('/knowledge-base/' + id, { method: 'DELETE' });
      showToast('File deleted.', 'success');
      load();
    } catch (e) { showToast('Delete failed: ' + e.message, 'error'); }
  }

  async function openPreview(id, name) {
    try {
      const d = await api('/knowledge-base/' + id);
      setPreview({ name, content: d.content || '(No content extracted)' });
    } catch (e) { showToast('Preview failed: ' + e.message, 'error'); }
  }

  const pct = Math.min(100, Math.round(ai?.usage_percent || 0));

  return (
    <main className="page">
      <div className="page-title">
        <div><h1>Knowledge Base</h1><p>Teach Royaa how your business works.</p></div>
        <button className="btn primary" onClick={() => inputRef.current?.click()} disabled={uploading}>
          <Icon name="upload" size={17} /> {uploading ? 'Uploading…' : 'Upload files'}
        </button>
        <input ref={inputRef} type="file" hidden multiple accept=".pdf,.docx,.doc,.txt,.xlsx,.xls" onChange={e => upload(e.target.files)} />
      </div>

      {ai && (
        <section className="knowledge-summary card">
          <div>
            <span><Icon name="spark" /></span>
            <p><b>AI knowledge status</b><small>Royaa uses this content to write accurate, business-specific replies.</small></p>
            <strong>{pct}%</strong>
          </div>
          <div className="knowledge-bar"><i style={{ width: `${pct}%`, background: pct > 90 ? 'var(--primary)' : undefined }} /></div>
          <div className="knowledge-numbers">
            <span><b>{ai.total_files ?? meta.total_files}</b> files loaded</span>
            <span><b>{(ai.ai_sees_chars || 0).toLocaleString()}</b> characters visible</span>
            <span><b>{(ai.limit_chars || 80000).toLocaleString()}</b> character limit</span>
          </div>
          {ai.uses_excerpts && <small className="knowledge-note">Your knowledge base is larger than the current AI model reads at once, so each reply uses the passages most relevant to the customer's message.</small>}
        </section>
      )}

      <section className="upload-zone" style={dragging ? { borderColor: 'var(--primary)', background: '#fff6f3' } : undefined}
        onDragOver={e => { e.preventDefault(); setDragging(true); }}
        onDragLeave={() => setDragging(false)}
        onDrop={e => { e.preventDefault(); setDragging(false); upload(e.dataTransfer.files); }}>
        <span><Icon name="upload" size={25} /></span>
        <h3>{uploading ? 'Uploading…' : 'Drop files here to train Royaa'}</h3>
        <p>PDF, DOCX, TXT or XLSX · Up to 5 MB each</p>
        <button className="btn soft" onClick={() => inputRef.current?.click()} disabled={uploading}>Browse files</button>
      </section>

      <section className="files card">
        <div className="card-head"><div><h3>Your files</h3><p>{meta.total_files} file{meta.total_files === 1 ? '' : 's'} · {fmtSize(meta.total_size_bytes)} total</p></div></div>
        {files === null ? <Loader /> : files.length === 0 ? (
          <div className="muted-empty"><Icon name="file" size={28} /><b>No files uploaded yet</b>Upload PDFs, DOCX or TXT files so the AI can answer customer questions accurately.</div>
        ) : files.map(f => {
          const ext = (f.filename.split('.').pop() || '').toLowerCase();
          return (
            <div className="file-row" key={f.id}>
              <span className={`file-type ${TYPE_CLASS[ext] || 'f0'}`}><Icon name="file" /></span>
              <p><b>{f.filename}</b><small>{fmtSize(f.file_size)} · Uploaded {f.uploaded_at?.slice(0, 10)}</small></p>
              {f.file_size > 0
                ? <em><Icon name="check" size={13} /> AI can read this file</em>
                : <em style={{ color: '#a44a39' }}><Icon name="alert" size={13} /> No text extracted</em>}
              <button onClick={() => openPreview(f.id, f.filename)}>Preview</button>
              <button onClick={() => remove(f.id, f.filename)} style={{ color: '#b84e3d' }}>Delete</button>
            </div>
          );
        })}
      </section>

      <TryAI onDone={onSummary} onNav={onNav} compact />

      {preview && (
        <div className="modal-overlay" onClick={() => setPreview(null)}>
          <div className="modal" onClick={e => e.stopPropagation()}>
            <header>
              <div><h3>{preview.name}</h3><small>{preview.content.length.toLocaleString()} characters</small></div>
              <button onClick={() => setPreview(null)} aria-label="Close"><Icon name="x" size={16} /></button>
            </header>
            <pre>{preview.content}</pre>
          </div>
        </div>
      )}
    </main>
  );
}
