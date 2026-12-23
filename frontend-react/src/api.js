// src/api.js  — Shared API client
const BASE = '/api';

export function getToken() { return localStorage.getItem('token'); }
export function getCompany() {
  try { return JSON.parse(localStorage.getItem('company') || '{}'); }
  catch { return {}; }
}
export function logout() { localStorage.clear(); window.location.href = '/'; }

export async function api(path, opts = {}) {
  const headers = {
    'Content-Type': 'application/json',
    'Authorization': 'Bearer ' + getToken(),
    ...opts.headers,
  };
  const res = await fetch(BASE + path, { ...opts, headers });
  if (res.status === 401) { logout(); throw new Error('unauthorized'); }
  if (res.status === 402) throw new Error('trial_expired');
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(errorText(data.detail) || data.message || `HTTP ${res.status}`);
  return data;
}

// FastAPI validation errors arrive as [{ loc, msg, ... }] — turn them into readable text.
function errorText(detail) {
  if (!detail) return '';
  if (typeof detail === 'string') return detail;
  if (Array.isArray(detail)) {
    return detail.map(d => {
      const field = Array.isArray(d.loc) ? d.loc[d.loc.length - 1] : '';
      const msg = String(d.msg || '').replace(/^Value error,\s*/i, '');
      return field && field !== 'body' ? `${field}: ${msg}` : msg;
    }).join(' · ');
  }
  return detail.message || detail.msg || JSON.stringify(detail);
}

export async function uploadFile(path, formData) {
  const res = await fetch(BASE + path, {
    method: 'POST',
    headers: { 'Authorization': 'Bearer ' + getToken() },
    body: formData,
  });
  if (!res.ok) {
    const d = await res.json();
    throw new Error(errorText(d.detail) || 'Upload failed');
  }
  return res.json();
}

// Helpers
export function timeAgo(iso) {
  // Backend stores UTC datetimes without 'Z' — force UTC parsing
  const utcIso = iso && !iso.endsWith('Z') && !iso.includes('+') ? iso + 'Z' : iso;
  const d = Math.floor((Date.now() - new Date(utcIso)) / 60000);
  if (d < 0) return 'just now';  // clock skew guard
  if (d < 1) return 'just now';
  if (d < 60) return d + 'm ago';
  if (d < 1440) return Math.floor(d / 60) + 'h ago';
  return Math.floor(d / 1440) + 'd ago';
}
export function catClass(c) {
  return ({ Support: 'blue', Complaint: 'red', 'General Inquiry': 'yellow', 'Sales/Partnership': 'green', Spam: 'gray' })[c] || 'gray';
}
export function statusClass(s) {
  return ({ auto_replied: 'green', pending_review: 'orange', escalated: 'red', sent: 'blue', failed: 'red', pending: 'orange', ignored: 'gray' })[s] || 'gray';
}
export function statusLabel(s) {
  return ({
    auto_replied:   'Auto Replied',
    pending_review: 'Needs Review',
    escalated:      'Escalated',
    sent:           'Sent',
    failed:         'Failed',
    pending:        'Pending',
    ignored:        'Ignored',
  })[s] || s;
}
export function confColor(c) { return c >= 80 ? '#10B981' : c >= 60 ? '#F59E0B' : '#EF4444'; }
export function fileIcon(t) { return ({ pdf: '📄', docx: '📝', xlsx: '📊', txt: '📃' })[t] || '📁'; }
