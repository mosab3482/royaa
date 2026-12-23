// src/components/Toast.jsx
import { useEffect } from 'react';
import { Icon } from './ui';

export default function Toast({ msg, type = 'success', onClose }) {
  useEffect(() => {
    const t = setTimeout(onClose, 4000);
    return () => clearTimeout(t);
  }, [onClose]);

  return (
    <div className={`toast ${type}`} role="status">
      <Icon name={type === 'success' ? 'check' : 'alert'} /> {msg}
      <button onClick={onClose} aria-label="Dismiss"><Icon name="x" size={15} /></button>
    </div>
  );
}
