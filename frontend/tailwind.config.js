const token = (name) => `rgb(var(--${name}) / <alpha-value>)`;
const GRAY_STEPS = [50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950];

/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      fontFamily: {
        heading: ['Outfit', 'sans-serif'],
        body: ['Inter', 'sans-serif'],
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
        gray: Object.fromEntries(GRAY_STEPS.map((k) => [k, token(`gray-${k}`)])),
        'brand-purple': '#A855F7',
        'brand-pink': '#EC4899',
      },
      boxShadow: {
        soft: 'var(--shadow-soft)',
      },
      animation: {
        'fade-in-up': 'fadeInUp 0.6s ease-out forwards',
        'fade-in': 'fadeIn 0.4s ease-out forwards',
        'slide-in-right': 'slideInRight 0.5s ease-out forwards',
        'pulse-glow': 'pulse-glow 3s ease-in-out infinite',
        'heartbeat': 'heartbeat 1.5s ease-in-out infinite',
        'float': 'float 4s ease-in-out infinite',
        'match-celebration': 'match-celebration 0.8s cubic-bezier(0.175, 0.885, 0.32, 1.275) forwards',
        'card-swipe-right': 'card-swipe-right 0.4s ease-out forwards',
        'card-swipe-left': 'card-swipe-left 0.4s ease-out forwards',
        'card-enter': 'card-enter 0.28s cubic-bezier(0.2, 0.8, 0.2, 1) both',
      },
      keyframes: {
        fadeInUp: {
          '0%': { opacity: '0', transform: 'translateY(20px)' },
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
        'pulse-glow': {
          '0%, 100%': { boxShadow: '0 0 20px rgba(139,92,246,0.3)' },
          '50%': { boxShadow: '0 0 40px rgba(139,92,246,0.3), 0 0 80px rgba(139,92,246,0.15)' },
        },
        heartbeat: {
          '0%, 100%': { transform: 'scale(1)' },
          '14%': { transform: 'scale(1.15)' },
          '28%': { transform: 'scale(1)' },
          '42%': { transform: 'scale(1.15)' },
          '70%': { transform: 'scale(1)' },
        },
        float: {
          '0%, 100%': { transform: 'translateY(0px)' },
          '50%': { transform: 'translateY(-10px)' },
        },
        'match-celebration': {
          '0%': { transform: 'scale(0)', opacity: '0' },
          '50%': { transform: 'scale(1.2)' },
          '100%': { transform: 'none', opacity: '1' },
        },
        'card-swipe-right': {
          to: { transform: 'translateX(150%) rotate(20deg)', opacity: '0' },
        },
        'card-swipe-left': {
          to: { transform: 'translateX(-150%) rotate(-20deg)', opacity: '0' },
        },
        'card-enter': {
          from: { transform: 'scale(0.95) translateY(8px)', opacity: '0.6' },
          to: { transform: 'none', opacity: '1' },
        },
      },
    },
  },
  plugins: [],
}
