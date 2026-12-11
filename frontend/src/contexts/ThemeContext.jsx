import { createContext, useContext, useEffect, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { StatusBar, Style } from '@capacitor/status-bar';

// Mesmas cores de --canvas no index.css
const CANVAS = { dark: '#0b0a10', light: '#f6f6fa' };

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

export function ThemeProvider({ children }) {
  const [theme, setTheme] = useState(() => {
    const saved = localStorage.getItem('onematch-theme-v2');
    if (saved) return saved;
    // Padrão do app atual é 'dark'
    return 'dark';
  });

  useEffect(() => {
    // Sincroniza a classe do tema no root element (html)
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem('onematch-theme-v2', theme);
    syncSystemBars(theme);
  }, [theme]);

  // Função para mudar de tema com suporte à transição circular
  const toggleTheme = (x, y) => {
    const newTheme = theme === 'dark' ? 'light' : 'dark';

    // Se a API não for suportada (navegadores antigos), só muda
    if (!document.startViewTransition) {
      setTheme(newTheme);
      return;
    }

    // Configura o ponto de origem do clique no CSS (variáveis usadas pelo clip-path)
    document.documentElement.style.setProperty('--click-x', `${x}px`);
    document.documentElement.style.setProperty('--click-y', `${y}px`);

    // Inicia a transição
    document.startViewTransition(() => {
      setTheme(newTheme);
    });
  };

  return (
    <ThemeContext.Provider value={{ theme, toggleTheme }}>
      {children}
    </ThemeContext.Provider>
  );
}

export const useTheme = () => useContext(ThemeContext);
