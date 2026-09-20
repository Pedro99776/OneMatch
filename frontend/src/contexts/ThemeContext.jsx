import { createContext, useContext, useEffect, useState } from 'react';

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
