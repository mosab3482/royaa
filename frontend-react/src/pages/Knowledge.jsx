// src/pages/Knowledge.jsx
import { useEffect, useState } from 'react';
import { api, uploadFile, fileIcon } from '../api';

export default function Knowledge({ showToast }) {
  const [files, setFiles] = useState([]);
  const [meta, setMeta] = useState({ total_files: 0, total_size_bytes: 0 });
  const [aiStatus, setAiStatus] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [preview, setPreview] = useState(null); // { name, content }

  async function load() {
    const d = await api('/knowledge-base');
    setFiles(d.files); setMeta(d);
    loadAiStatus();
  }
  async function loadAiStatus() {
    try {
      const info = await api('/ai/kb-debug');
      setAiStatus(info);
    } catch { setAiStatus(null); }
  }
  useEffect(() => { load(); }, []);

  async function handleUpload(e) {
    const fileList = Array.from(e.target.files);
    if (!fileList.length) return;
    setUploading(true);
    let ok = 0, fail = 0;
    for (const f of fileList) {
      try {
        const fd = new FormData(); fd.append('file', f);
        await uploadFile('/knowledge-base/upload', fd);
        ok++;
      } catch (err) { fail++; showToast('Failed: ' + err.message, 'error'); }
    }
    setUploading(false);
    e.target.value = '';
    if (ok > 0) showToast(`✅ ${ok} file(s) uploaded — AI knowledge updated!`, 'success');
    load();
  }

  async function deleteFile(id) {
    if (!confirm('Delete this file?')) return;
    await api('/knowledge-base/' + id, { method: 'DELETE' });
    showToast('File deleted.', 'success');
    load();
  }

  async function openPreview(id, name) {
    const d = await api('/knowledge-base/' + id);
    setPreview({ name, content: d.content || '(No content extracted)' });
  }

  const pct = aiStatus?.usage_percent || 0;
  const pctColor = pct > 90 ? 'var(--red)' : pct > 60 ? 'var(--orange)' : 'var(--green)';

  return (
    <div className="page-content">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '1.2rem' }}>
        <div>
          <h2 className="page-title" style={{ margin: 0 }}>Knowledge Base</h2>
          <p style={{ color: 'var(--sub)', fontSize: '.9rem', marginTop: '.3rem' }}>
            {meta.total_files} file(s) · {(meta.total_size_bytes / 1024).toFixed(1)} KB stored
          </p>
        </div>
        <label style={{ cursor: 'pointer' }}>
          <span className={`btn btn-primary ${uploading ? 'btn-disabled' : ''}`}>
            {uploading ? '⏳ Uploading…' : '📄 Upload File'}
          </span>
          <input type="file" style={{ display: 'none' }} multiple accept=".pdf,.docx,.doc,.txt,.xlsx,.xls" onChange={handleUpload} disabled={uploading} />
        </label>
      </div>

      {/* AI Status bar */}
      {aiStatus && (
        <div className="ai-status-bar">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '.5rem' }}>
            <strong style={{ fontSize: '.9rem' }}>🤖 AI Knowledge Status</strong>
            <span style={{ fontSize: '.8rem', color: pctColor, fontWeight: 700 }}>{pct}% of limit used</span>
          </div>
          <div className="usage-bar" style={{ marginBottom: '.8rem' }}>
            <div className="usage-fill" style={{ width: Math.min(pct, 100) + '%', background: pctColor }} />
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '.5rem', fontSize: '.8rem' }}>
            {[
              ['Files loaded', aiStatus.total_files],
              ['AI sees', (aiStatus.ai_sees_chars || 0).toLocaleString() + ' chars'],
              ['Limit', ((aiStatus.limit_chars || 80000) / 1000).toFixed(0) + 'k chars'],
            ].map(([label, val]) => (
              <div key={label} style={{ background: 'rgba(255,255,255,.06)', borderRadius: 8, padding: '.5rem .7rem' }}>
                <div style={{ color: 'var(--sub)' }}>{label}</div>
                <div style={{ fontWeight: 700, color: 'var(--text)' }}>{val}</div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* File list */}
      <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: '1rem', minHeight: 80 }}>
        {files.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '2.5rem', color: 'var(--sub)' }}>
            <div style={{ fontSize: '2.5rem', marginBottom: '.7rem' }}>📂</div>
            <strong>No files uploaded yet</strong>
            <p style={{ fontSize: '.85rem', marginTop: '.3rem' }}>Upload PDFs, DOCX or TXT files so the AI can answer customer questions accurately.</p>
          </div>
        ) : files.map(f => (
          <div key={f.id} className="kb-item">
            <span className="kb-icon">{fileIcon(f.file_type)}</span>
            <div className="kb-info">
              <strong>{f.filename}</strong>
              <span>
                {(f.file_size / 1024).toFixed(1)} KB · {f.uploaded_at?.slice(0, 10)} ·{' '}
                {f.file_size > 0
                  ? <span style={{ color: 'var(--green)' }}>✓ AI can read this file</span>
                  : <span style={{ color: 'var(--red)' }}>⚠ No text extracted</span>}
              </span>
            </div>
            <button className="btn-sm" onClick={() => openPreview(f.id, f.filename)}>👁 Preview</button>
            <button className="btn-sm danger" onClick={() => deleteFile(f.id)}>Delete</button>
          </div>
        ))}
      </div>

      <div style={{ marginTop: '1rem', fontSize: '.8rem', color: 'var(--sub)', textAlign: 'center' }}>
        💡 Supported: PDF, DOCX, TXT, XLSX &nbsp;·&nbsp; Max 5MB per file &nbsp;·&nbsp; The AI uses <strong>all</strong> uploaded files to answer customer emails
      </div>

      {/* Preview modal */}
      {preview && (
        <div
          onClick={() => setPreview(null)}
          style={{
            position: 'fixed', inset: 0,
            background: 'rgba(0,0,0,.8)',
            zIndex: 9999,
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            padding: '1.5rem',
            fontFamily: "'Inter', sans-serif",
          }}>
          <div
            onClick={e => e.stopPropagation()}
            style={{
              background: '#13172B',
              border: '1px solid rgba(255,255,255,.08)',
              borderRadius: 16,
              width: '100%', maxWidth: 780,
              maxHeight: '85vh',
              display: 'flex', flexDirection: 'column',
              boxShadow: '0 25px 60px rgba(0,0,0,.7)',
              overflow: 'hidden',
            }}>
            {/* Header */}
            <div style={{
              padding: '1.2rem 1.5rem',
              borderBottom: '1px solid rgba(255,255,255,.08)',
              display: 'flex', justifyContent: 'space-between', alignItems: 'center',
              flexShrink: 0,
              background: '#0F1320',
            }}>
              <div>
                <strong style={{ fontSize: '1rem', color: '#E2E8F0' }}>{preview.name}</strong>
                <span style={{ marginLeft: '.8rem', fontSize: '.8rem', color: '#64748B' }}>
                  {preview.content.length.toLocaleString()} chars
                </span>
              </div>
              <button
                onClick={() => setPreview(null)}
                style={{
                  background: 'none', border: 'none',
                  fontSize: '1.5rem', cursor: 'pointer',
                  color: '#94A3B8', lineHeight: 1,
                  padding: '.25rem .5rem', borderRadius: 6,
                }}>
                ×
              </button>
            </div>
            {/* Body — scrollable */}
            <div style={{ flex: 1, overflowY: 'auto', padding: '1.5rem', background: '#13172B' }}>
              <pre style={{
                fontFamily: "'Courier New', Courier, monospace",
                fontSize: '.82rem',
                lineHeight: 1.8,
                whiteSpace: 'pre-wrap',
                wordBreak: 'break-word',
                color: '#CBD5E1',
                margin: 0,
              }}>
                {preview.content}
              </pre>
            </div>
            {/* Footer */}
            <div style={{
              padding: '.9rem 1.5rem',
              borderTop: '1px solid rgba(255,255,255,.08)',
              display: 'flex', justifyContent: 'flex-end',
              background: '#0B0F1A',
              flexShrink: 0,
            }}>
              <button
                onClick={() => setPreview(null)}
                style={{
                  background: 'linear-gradient(135deg,#7C3AED,#4F46E5)',
                  color: '#fff', border: 'none',
                  borderRadius: 9, padding: '.6rem 1.4rem',
                  fontWeight: 700, fontSize: '.88rem', cursor: 'pointer',
                  boxShadow: '0 2px 10px rgba(124,58,237,.4)',
                }}>
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
