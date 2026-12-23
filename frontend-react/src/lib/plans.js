// src/lib/plans.js — one source for plan names, prices and contents (keep in sync with backend PLANS)
export const PLANS = [
  { id: 'free', name: 'Free', monthly: 0, yearly: 0, for: 'Try Royaa on your email',
    features: ['50 AI messages / month', 'Email channel', '1 knowledge file', 'Arabic, English and French'] },
  { id: 'starter', name: 'Starter', monthly: 9, yearly: 90, for: 'Small shops answering email and WhatsApp',
    features: ['500 AI messages / month', 'Email + WhatsApp', '5 knowledge files', 'Choose auto-send or review'] },
  { id: 'growth', name: 'Pro', monthly: 24, yearly: 240, recommended: true, for: 'Businesses selling on social media',
    features: ['2,500 AI messages / month', 'Email, WhatsApp, Messenger and Instagram', 'Unlimited knowledge files', 'Custom AI instructions'] },
  { id: 'business', name: 'Business', monthly: 59, yearly: 590, for: 'High-volume support teams',
    features: ['10,000 AI messages / month', 'Everything in Pro', 'Priority email support'] },
];

export const planName = (id) => PLANS.find(p => p.id === id)?.name
  || { trial: 'Free trial', basic: 'Basic (legacy)', pro: 'Pro (legacy)' }[id] || id;
