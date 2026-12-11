import { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { flushSync } from 'react-dom';
import { Capacitor } from '@capacitor/core';
import { StatusBar, Style } from '@capacitor/status-bar';

// Mesmas cores de --canvas no index.css
const CANVAS = { dark: '#141014', light: '#f7f3f1' };
const STORAGE_KEY = 'onematch-theme-v2';
const MODES = ['system', 'light', 'dark'];

const lightQuery = () => (typeof window !== 'undefined' && window.matchMedia
  ? window.matchMedia('(prefers-color-scheme: light)')
  : null);

/** Tema do aparelho agora ('light' ou 'dark'). */
function systemTheme() {
  return lightQuery()?.matches ? 'light' : 'dark';
}

/** Barra do navegador (theme-color) e barra de status do Android seguem o tema. */
function syncSystemBars(theme) {
  const color = CANVAS[theme] || CANVAS.dark;
  document.documentElement.style.backgroundColor = color;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', color);
  if (!Capacitor.isNativePlatform()) return;
  // Style.Dark = ícones claros (para fundo escuro)
  StatusBar.setStyle({ style: theme === 'light' ? Style.Light : Style.Dark }).catch(() => {});
  if (Capacitor.getPlatform() === 'android') StatusBar.setBackgroundColor({ color }).catch(() => {});
}

const ThemeContext = createContext();

/**
 * mode: o que a pessoa escolheu ('system', 'light' ou 'dark'; padrão 'system').
 * theme: o tema aplicado de fato ('light' ou 'dark').
 */
export function ThemeProvider({ children }) {
  const [mode, setModeState] = useState(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (MODES.includes(saved)) return saved;
    } catch { /* sem localStorage */ }
    return 'system';
  });
  const [deviceTheme, setDeviceTheme] = useState(systemTheme);

  // Acompanha o tema do aparelho (só importa no modo 'system')
  useEffect(() => {
    const query = lightQuery();
    if (!query) return undefined;
    const onChange = () => setDeviceTheme(query.matches ? 'light' : 'dark');
    onChange();
    query.addEventListener?.('change', onChange);
    return () => query.removeEventListener?.('change', onChange);
  }, []);

  const theme = mode === 'system' ? deviceTheme : mode;

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    syncSystemBars(theme);
  }, [theme]);

  useEffect(() => {
    try { localStorage.setItem(STORAGE_KEY, mode); } catch { /* sem localStorage */ }
  }, [mode]);

  /** Troca o modo; com x/y, o novo tema se abre em círculo a partir do toque. */
  const setMode = useCallback((next, x, y) => {
    if (!MODES.includes(next)) return;
    const nextTheme = next === 'system' ? systemTheme() : next;
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    // Sem mudança visível, ou navegador sem a API: só troca
    if (nextTheme === theme || !document.startViewTransition || reduce || x == null) {
      setModeState(next);
      return;
    }
    document.documentElement.style.setProperty('--click-x', `${x}px`);
    document.documentElement.style.setProperty('--click-y', `${y}px`);
    // O tema novo precisa estar no DOM quando a função retorna
    document.startViewTransition(() => {
      document.documentElement.setAttribute('data-theme', nextTheme);
      flushSync(() => setModeState(next));
    });
  }, [theme]);

  // Compatível com o uso antigo: alterna entre claro e escuro
  const toggleTheme = useCallback((x, y) => {
    setMode(theme === 'dark' ? 'light' : 'dark', x, y);
  }, [setMode, theme]);

  return (
    <ThemeContext.Provider value={{ theme, mode, setMode, toggleTheme }}>
      {children}
    </ThemeContext.Provider>
  );
}

export const useTheme = () => useContext(ThemeContext);
