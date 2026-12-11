const token = (name) => `rgb(var(--${name}) / <alpha-value>)`;
const GRAY_STEPS = [50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950];
const scale = (name) => Object.fromEntries(GRAY_STEPS.map((k) => [k, token(`${name}-${k}`)]));

// Framboesa: a cor de ação. Os nomes antigos (purple, pink, fuchsia) apontam
// para a mesma escala, então telas que ainda usam essas classes já saem na
// paleta nova sem precisar de edição uma a uma.
const act = { ...scale('act'), DEFAULT: token('act-500') };

/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      fontFamily: {
        heading: ['Fraunces', 'Georgia', 'serif'],
        body: ['Figtree', 'system-ui', 'sans-serif'],
      },
      // Cores com nome de função: os valores vêm de variáveis CSS (index.css)
      // e mudam com o tema. `gray` também: a escala se inverte no tema claro,
      // então text-gray-100 é sempre "texto forte sobre a superfície".
      colors: {
        canvas: token('canvas'),
        surface: {
          DEFAULT: token('surface'),
          2: token('surface-2'),
          sunken: token('surface-sunken'),
        },
        fg: token('fg'),
        line: token('line'),
        gray: scale('gray'),
        act,
        purple: act,
        pink: act,
        fuchsia: act,
        // Vinho para momentos (match, primeiro encontro) e blush para áreas suaves.
        moment: token('moment'),
        soft: token('soft'),
      },
      borderRadius: {
        card: '26px',
        sheet: '24px',
        field: '14px',
      },
      boxShadow: {
        soft: 'var(--shadow-soft)',
      },
      // Movimento só quando o estado muda. Curva curta sem passar do ponto.
      animation: {
        // Muitas telas usam: ficou mais curta e com deslocamento menor
        'fade-in-up': 'fadeInUp 0.3s cubic-bezier(0.2, 0.8, 0.2, 1) both',
        'fade-in': 'fadeIn 0.4s ease-out forwards',
        'slide-in-right': 'slideInRight 0.5s ease-out forwards',
        // Sem brilho pulsando nem coisas flutuando: os nomes ficam para não
        // quebrar quem ainda usa.
        'pulse-glow': 'none',
        'heartbeat': 'none',
        'float': 'none',
        // Janela de baixo subindo
        'sheet-up': 'sheetUp 0.26s cubic-bezier(0.2, 0.8, 0.2, 1) both',
        // Mensagem nova entrando no chat
        'msg-in': 'msgIn 0.16s cubic-bezier(0.2, 0.8, 0.2, 1) both',
        // Troca de conteúdo no mesmo lugar
        'fade-swap': 'fadeIn 0.2s ease-out both',
        // Traço sendo desenhado (path com pathLength="1" e stroke-dasharray: 1)
        'draw': 'draw 1s cubic-bezier(0.65, 0, 0.35, 1) both',
        // "Digitando…": três pontos em onda (cada ponto com animation-delay próprio)
        'typing': 'typing 1.2s ease-in-out infinite',
        // Bloco aparecendo de baixo
        'rise': 'rise 0.3s cubic-bezier(0.2, 0.8, 0.2, 1) both',
      },
      keyframes: {
        fadeInUp: {
          '0%': { opacity: '0', transform: 'translateY(12px)' },
          '100%': { opacity: '1', transform: 'none' },
        },
        fadeIn: {
          '0%': { opacity: '0' },
          '100%': { opacity: '1' },
        },
        slideInRight: {
          '0%': { opacity: '0', transform: 'translateX(30px)' },
          '100%': { opacity: '1', transform: 'none' },
        },
        sheetUp: {
          from: { transform: 'translateY(100%)' },
          to: { transform: 'none' },
        },
        msgIn: {
          from: { opacity: '0', transform: 'translateY(8px)' },
          to: { opacity: '1', transform: 'none' },
        },
        // A ponta redonda deixa um ponto à mostra com o traço ainda vazio
        draw: {
          from: { strokeDashoffset: '1', opacity: '0' },
          '2%': { opacity: '1' },
          to: { strokeDashoffset: '0', opacity: '1' },
        },
        typing: {
          '0%, 60%, 100%': { transform: 'translateY(0)' },
          '30%': { transform: 'translateY(-3px)' },
        },
        rise: {
          from: { opacity: '0', transform: 'translateY(10px)' },
          to: { opacity: '1', transform: 'none' },
        },
      },
    },
  },
  plugins: [],
}
