// src/lib/shared.js — non-component helpers & constants shared across pages

export function initials(name = '') {
  const parts = String(name).replace(/[<>"@].*$/, '').trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return '?';
  return (parts[0][0] + (parts[1]?.[0] || '')).toUpperCase();
}

export function senderName(sender = '') {
  // "Jane Doe <jane@x.com>" → "Jane Doe"; bare address → address
  const m = String(sender).match(/^\s*"?([^"<]+?)"?\s*<.+>\s*$/);
  return m ? m[1] : sender;
}

export const LANG_LABEL = { ar: 'Arabic', en: 'English', fr: 'French', both: 'Auto-detect' };

export const NAV = [
  ['dashboard',     'dashboard', 'Dashboard'],
  ['inbox',         'inbox',     'Inbox'],
  ['knowledge',     'book',      'Knowledge Base'],
  ['settings',      'settings',  'Settings'],
  ['billing',       'file',      'Billing'],
  ['notifications', 'bell',      'Notifications'],
];

export const EMAIL_PRESETS = [
  { key: 'gmail',   label: 'Gmail',   imap: 'imap.gmail.com',        smtp: 'smtp.gmail.com',      url: 'https://myaccount.google.com/apppasswords',
    title: 'Create a Gmail App Password', path: 'Google Account → Security → 2-Step Verification → App passwords' },
  { key: 'outlook', label: 'Outlook', imap: 'outlook.office365.com', smtp: 'smtp.office365.com',  url: null,
    title: 'Use “Continue with Microsoft” for Outlook', path: 'Outlook.com, Hotmail and Microsoft 365 no longer accept app passwords for mail apps. The Microsoft button above is the reliable way to connect.' },
  { key: 'zoho',    label: 'Zoho',    imap: 'imap.zoho.com',         smtp: 'smtp.zoho.com',       url: 'https://accounts.zoho.com/home#security/app-specific-password',
    title: 'Create a Zoho App-Specific Password', path: 'accounts.zoho.com → Security → App-Specific Passwords · enable IMAP in Mail settings' },
  { key: 'yahoo',   label: 'Yahoo',   imap: 'imap.mail.yahoo.com',   smtp: 'smtp.mail.yahoo.com', url: 'https://login.yahoo.com/account/security',
    title: 'Create a Yahoo App Password', path: 'login.yahoo.com/account/security → Two-step verification → Generate app password' },
  { key: 'custom',  label: 'Custom',  imap: '',                      smtp: '',                    url: null,
    title: 'Use your company mail server', path: 'Get the IMAP/SMTP host from your hosting provider or IT team (usually port 993 / 587)' },
];
