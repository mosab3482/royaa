// src/components/AccountBanner.jsx — one banner for whatever needs the owner's attention most
import { Icon } from './ui';

const fmt = iso => iso ? new Date(iso.endsWith('Z') ? iso : iso + 'Z').toLocaleDateString(undefined, { day: 'numeric', month: 'long' }) : '';

function pickBanner(s) {
  if (!s) return null;
  const sub = s.subscription || {};
  const email = s.channels?.email || {};
  if (sub.payment_failed) return { tone: 'danger', icon: 'card', title: 'Your last payment didn’t go through', text: 'Update your card so your plan keeps running.', cta: 'Fix payment', page: 'billing' };
  if (email.connected && email.status === 'error') return { tone: 'danger', icon: 'alert', title: 'Royaa can’t reach your inbox', text: email.error || 'Reconnect your email so new messages get replies.', cta: 'Reconnect', page: 'settings' };
  const end = sub.current_period_end;
  const daysLeft = end ? (new Date(end.endsWith('Z') ? end : end + 'Z') - Date.now()) / 86400000 : null;
  const nonRenewing = ['manual', 'paypal_once'].includes(sub.provider);
  if (sub.cancel_at_period_end && (!nonRenewing || (daysLeft !== null && daysLeft <= 7))) return {
    tone: 'warn', icon: 'clock', title: `Your ${s.plan_name} plan ends on ${fmt(sub.current_period_end)}`,
    text: sub.can_resume ? 'Changed your mind? Resume it with one click.' : nonRenewing ? 'Pay by card to keep it running without a gap.' : 'After that you move to the Free plan.',
    cta: sub.can_resume ? 'Resume plan' : 'Keep my plan', page: 'billing' };
  if (s.usage?.limit && s.usage.pct >= 80) return { tone: 'warn', icon: 'spark', title: `You’ve used ${Math.min(100, s.usage.pct)}% of this month’s AI messages`, text: s.usage.pct >= 100 ? 'Royaa has stopped writing replies until the 1st. Upgrade to keep going.' : 'Upgrade before you hit the limit to keep replies going.', cta: 'Upgrade', page: 'billing' };
  if (s.plan === 'trial') return { tone: 'trial', icon: 'spark', title: `${s.trial_days_left} day${s.trial_days_left === 1 ? '' : 's'} left in your free trial`, text: 'Every channel is included. Nothing is charged when it ends.', cta: 'See plans', page: 'billing' };
  if (s.plan === 'free') return { tone: 'trial', icon: 'spark', title: 'You’re on the Free plan', text: 'Email only, 50 AI messages a month. Add WhatsApp, Messenger and Instagram from $9.', cta: 'Upgrade', page: 'billing' };
  return null;
}

export default function AccountBanner({ summary, page, onNav }) {
  const b = pickBanner(summary);
  if (!b || page === b.page) return null;
  return (
    <div className={`account-banner ${b.tone}`} role="status">
      <span><Icon name={b.icon} size={17} /></span>
      <p><b>{b.title}</b><small>{b.text}</small></p>
      <button className="btn dark" onClick={() => onNav(b.page)}>{b.cta} <Icon name="arrow" size={14} /></button>
    </div>
  );
}
