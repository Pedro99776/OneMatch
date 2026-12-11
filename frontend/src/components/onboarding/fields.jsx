/** Componentes pequenos dos formulários do criar perfil. */

export function Label({ children, htmlFor, className = '' }) {
  return (
    <label htmlFor={htmlFor} className={`block text-sm font-semibold text-gray-400 mb-2 ${className}`}>
      {children}
    </label>
  );
}

/** Botão de escolha única (gênero, interesse): marcado fica com a cor de ação. */
export function choiceClass(selected, extra = '') {
  return `rounded-field border font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-act-500/40 ${extra} ${
    selected
      ? 'border-act-500 bg-act-500/10 text-gray-100'
      : 'border-line/15 bg-surface text-gray-300 hover:border-line/30'
  }`;
}

/** Chip de escolha múltipla (filtros). */
export function chipClass(selected) {
  return `px-3.5 py-2 rounded-full text-sm font-medium border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-act-500/40 ${
    selected
      ? 'bg-act-500/10 border-act-500 text-gray-100'
      : 'border-line/20 text-gray-400 hover:border-line/40'
  }`;
}
