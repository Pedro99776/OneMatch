import { createPortal } from 'react-dom';

/**
 * Renderiza janelas e overlays direto no <body>.
 *
 * Um elemento `position: fixed` deixa de cobrir a tela quando algum pai tem
 * transform, filter ou backdrop-filter (ex.: `.card:hover`, animações com
 * `forwards`). No celular o :hover "gruda" depois do toque, e a janela ficava
 * presa dentro do cartão. Pelo portal, nenhum pai interfere.
 */
export default function Portal({ children }) {
  if (typeof document === 'undefined') return children;
  return createPortal(children, document.body);
}
