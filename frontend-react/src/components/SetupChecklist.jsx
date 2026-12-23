// src/components/SetupChecklist.jsx — the four steps from sign-up to a first real reply
import { Icon } from './ui';

const STEPS = {
  channel:   ['Connect a channel', 'Gmail, Outlook, WhatsApp, Messenger or Instagram.', 'settings', 'Connect'],
  knowledge: ['Add your business knowledge', 'Prices, hours, policies, FAQs: a PDF, Word file or text.', 'knowledge', 'Upload'],
  try:       ['Try the AI on a real question', 'See the reply before any customer does.', null, 'Try below'],
  reply:     ['Approve or send your first reply', 'Replies appear in your inbox as customers write.', 'inbox', 'Open inbox'],
};

export default function SetupChecklist({ checklist, onNav }) {
  if (!checklist || checklist.done >= checklist.total) return null;
  const pct = Math.round((checklist.done / checklist.total) * 100);
  const next = checklist.steps.find(s => !s.done)?.id;
  return (
    <section className="setup-checklist card">
      <div className="card-head">
        <div><h3>Get Royaa answering customers</h3><p>{checklist.done} of {checklist.total} done</p></div>
        <div className="progress small"><i style={{ width: `${pct}%` }} /></div>
      </div>
      <ol>
        {checklist.steps.map((s, i) => {
          const [title, text, page, cta] = STEPS[s.id];
          return (
            <li key={s.id} className={s.done ? 'done' : s.id === next ? 'next' : ''}>
              <span>{s.done ? <Icon name="check" size={14} /> : i + 1}</span>
              <p><b>{title}</b><small>{text}</small></p>
              {!s.done && page && <button className={`btn ${s.id === next ? 'primary' : 'soft'}`} onClick={() => onNav(page)}>{cta}</button>}
              {!s.done && !page && <button className="btn soft" onClick={() => document.querySelector('.try-ai input')?.focus()}>{cta}</button>}
            </li>
          );
        })}
      </ol>
    </section>
  );
}
