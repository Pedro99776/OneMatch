import { createContext, useContext, useState, useCallback, useMemo } from 'react';
import { CheckCircle2, AlertCircle, Info } from 'lucide-react';

const ToastContext = createContext();

const ICONS = {
  success: <CheckCircle2 className="w-5 h-5 text-emerald-400 flex-shrink-0" />,
  error: <AlertCircle className="w-5 h-5 text-red-400 flex-shrink-0" />,
  info: <Info className="w-5 h-5 text-act-400 flex-shrink-0" />,
};

// Tempo da animação de saída (.toast-leaving no index.css)
const LEAVE_MS = 180;

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);

  const addToast = useCallback((message, type = 'info', options = {}) => {
    const id = options.id || Math.random().toString(36).slice(2, 11);
    setToasts((prev) => {
      if (options.id && prev.some((t) => t.id === options.id)) return prev;
      return [...prev, { id, message, type, leaving: false }];
    });
    const duration = options.duration || 4000;
    // Primeiro some (fade), depois sai da lista
    setTimeout(() => {
      setToasts((prev) => prev.map((t) => (t.id === id ? { ...t, leaving: true } : t)));
    }, Math.max(0, duration - LEAVE_MS));
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, duration);
  }, []);

  // Objeto estável: quem guarda o toast num efeito não precisa se reinscrever
  const toast = useMemo(() => ({
    success: (msg, opts) => addToast(msg, 'success', opts),
    error: (msg, opts) => addToast(msg, 'error', opts),
    info: (msg, opts) => addToast(msg, 'info', opts),
  }), [addToast]);

  return (
    <ToastContext.Provider value={toast}>
      {children}
      <div className="toast-container" role="status" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className={`toast ${t.leaving ? 'toast-leaving' : ''}`}>
            {ICONS[t.type] || ICONS.info}
            <span className="font-medium">{t.message}</span>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export const useToast = () => useContext(ToastContext);
