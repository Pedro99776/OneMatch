import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { X } from 'lucide-react';
import Portal from '../Portal';

const EASE = 'cubic-bezier(0.2, 0.8, 0.2, 1)';
const CLOSE_MS = 200;
// Arrastar para baixo: passou disso, fecha; menos que isso, volta
const CLOSE_DISTANCE = 80;
// Puxão rápido (px por ms) também fecha
const FLICK_SPEED = 0.6;

// Janelas abertas, da de baixo para a de cima: o Esc fecha só a de cima
const openStack = [];
// Mais de uma janela aberta: o corpo só volta a rolar quando todas fecham
let scrollLocks = 0;

function lockBodyScroll() {
  if (scrollLocks++ === 0) document.body.style.overflow = 'hidden';
  return () => {
    if (--scrollLocks === 0) document.body.style.overflow = '';
  };
}

const prefersReducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

function useIsDesktop() {
  const [desktop, setDesktop] = useState(() => window.matchMedia?.('(min-width: 1024px)').matches ?? false);
  useEffect(() => {
    const query = window.matchMedia?.('(min-width: 1024px)');
    if (!query) return undefined;
    const onChange = () => setDesktop(query.matches);
    query.addEventListener?.('change', onChange);
    return () => query.removeEventListener?.('change', onChange);
  }, []);
  return desktop;
}

/**
 * Janela que sobe de baixo, com alça para arrastar.
 *
 * - Fecha arrastando a alça/título para baixo, tocando fora, com Esc e com o
 *   botão voltar do Android (botão escondido com .back-button-intercept).
 * - No computador (>= 1024px), desktop="center" vira uma janela no meio da
 *   tela; desktop="sheet" continua presa embaixo.
 * - `onClose` deve fechar de fato (passar `open` para false).
 */
export default function Sheet({
  open,
  onClose,
  title,
  children,
  footer,
  maxWidth = 560,
  desktop = 'center',
  closeButton = true,
  className = '',
  bodyClassName = '',
}) {
  const [mounted, setMounted] = useState(open);
  const [closing, setClosing] = useState(false);
  const [entered, setEntered] = useState(false);
  const panelRef = useRef(null);
  const backdropRef = useRef(null);
  const drag = useRef(null);
  const openRef = useRef(open);
  const onCloseRef = useRef(onClose);
  const titleId = useId();
  const isDesktop = useIsDesktop();
  const centered = desktop === 'center' && isDesktop;

  openRef.current = open;
  onCloseRef.current = onClose;

  // Abre na hora; ao fechar, espera a animação de saída para desmontar
  useEffect(() => {
    if (open) {
      setMounted(true);
      setClosing(false);
      setEntered(false);
      if (panelRef.current) {
        panelRef.current.style.transform = '';
        panelRef.current.style.transition = '';
      }
      return undefined;
    }
    if (!mounted) return undefined;
    setClosing(true);
    const timer = setTimeout(() => {
      setMounted(false);
      setClosing(false);
    }, prefersReducedMotion() ? 0 : CLOSE_MS);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // Esc, rolagem travada e foco dentro da janela enquanto aberta
  useEffect(() => {
    if (!open) return undefined;
    const token = {};
    openStack.push(token);
    const unlock = lockBodyScroll();
    const previousFocus = document.activeElement;
    requestAnimationFrame(() => panelRef.current?.focus({ preventScroll: true }));

    const onKey = (e) => {
      if (e.key === 'Escape' && openStack[openStack.length - 1] === token) {
        e.stopPropagation();
        onCloseRef.current?.();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      openStack.splice(openStack.indexOf(token), 1);
      unlock();
      if (previousFocus && typeof previousFocus.focus === 'function') previousFocus.focus({ preventScroll: true });
    };
  }, [open]);

  // ---------------------------------------------------------------- arrastar

  const setOffset = (y, transition) => {
    const panel = panelRef.current;
    if (!panel) return;
    panel.style.transition = transition || 'none';
    panel.style.transform = y ? `translateY(${y}px)` : '';
    if (backdropRef.current) {
      const h = panel.offsetHeight || 1;
      backdropRef.current.style.transition = transition ? `opacity ${CLOSE_MS}ms ${EASE}` : 'none';
      backdropRef.current.style.opacity = y ? String(Math.max(0, 1 - y / h)) : '';
    }
  };

  const onPointerDown = useCallback((e) => {
    if (centered || closing || e.button > 0) return;
    // Botões no cabeçalho (ex.: fechar) continuam funcionando
    if (e.target.closest('button, a, input, textarea, select')) return;
    drag.current = { startY: e.clientY, lastY: e.clientY, lastT: e.timeStamp, speed: 0, dy: 0 };
    // Arraste no meio da entrada: tira a animação para o dedo mandar
    setEntered(true);
    e.currentTarget.setPointerCapture?.(e.pointerId);
  }, [centered, closing]);

  const onPointerMove = (e) => {
    const d = drag.current;
    if (!d) return;
    const dt = Math.max(1, e.timeStamp - d.lastT);
    d.speed = (e.clientY - d.lastY) / dt;
    d.lastY = e.clientY;
    d.lastT = e.timeStamp;
    // Para cima não sai do lugar; para baixo acompanha o dedo
    d.dy = Math.max(0, e.clientY - d.startY);
    setOffset(d.dy);
  };

  const endDrag = (e) => {
    const d = drag.current;
    if (!d) return;
    drag.current = null;
    e.currentTarget.releasePointerCapture?.(e.pointerId);
    const shouldClose = d.dy > CLOSE_DISTANCE || (d.dy > 12 && d.speed > FLICK_SPEED);
    if (!shouldClose) {
      setOffset(0, `transform ${CLOSE_MS}ms ${EASE}`);
      return;
    }
    const panel = panelRef.current;
    if (panel) {
      panel.style.transition = `transform ${CLOSE_MS}ms ${EASE}`;
      panel.style.transform = 'translateY(100%)';
    }
    if (backdropRef.current) {
      backdropRef.current.style.transition = `opacity ${CLOSE_MS}ms ${EASE}`;
      backdropRef.current.style.opacity = '0';
    }
    onCloseRef.current?.();
    // Se quem abriu não fechou, a janela volta para o lugar
    setTimeout(() => {
      if (openRef.current) setOffset(0, `transform ${CLOSE_MS}ms ${EASE}`);
    }, CLOSE_MS + 150);
  };

  if (!mounted) return null;

  // Entrada: sobe de baixo (no meio da tela, aparece subindo um pouco).
  // Depois da entrada a animação sai, para o arraste poder mover a janela.
  let motion = '';
  if (closing) {
    motion = centered
      ? 'opacity-0 translate-y-2 transition-[opacity,transform] duration-200 ease-in'
      : 'translate-y-full transition-transform duration-200 ease-in';
  } else if (!entered) {
    motion = centered ? 'animate-rise' : 'animate-sheet-up';
  }

  const bottomPad = { paddingBottom: centered ? '20px' : 'calc(var(--sab) + 20px)' };

  return (
    <Portal>
      <div
        className={`fixed inset-0 z-[100] flex justify-center ${centered ? 'items-center p-6' : 'items-end'}`}
      >
        <div
          ref={backdropRef}
          className={`absolute inset-0 bg-black/60 ${closing ? 'opacity-0 transition-opacity duration-200' : 'animate-fade-swap'}`}
          onClick={() => onCloseRef.current?.()}
          aria-hidden="true"
        />

        {/* Botão voltar do Android: o App.jsx clica no último .back-button-intercept */}
        {open && (
          <button
            type="button"
            className="back-button-intercept sr-only"
            tabIndex={-1}
            aria-hidden="true"
            onClick={() => onCloseRef.current?.()}
          />
        )}

        <div
          ref={panelRef}
          role="dialog"
          aria-modal="true"
          aria-labelledby={title ? titleId : undefined}
          tabIndex={-1}
          style={{ maxWidth }}
          onAnimationEnd={(e) => { if (e.target === e.currentTarget) setEntered(true); }}
          className={`relative w-full flex flex-col bg-surface border border-line/10 shadow-soft outline-none ${
            centered ? 'rounded-sheet max-h-[85dvh]' : 'rounded-t-sheet border-b-0 max-h-[92dvh]'
          } ${motion} ${className}`}
        >
          {/* Alça e título: área de arrastar */}
          <div
            className={`flex-shrink-0 select-none ${centered ? '' : 'cursor-grab active:cursor-grabbing'}`}
            style={centered ? undefined : { touchAction: 'none' }}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={endDrag}
            onPointerCancel={endDrag}
          >
            {!centered && (
              <div className="flex justify-center pt-2.5 pb-1">
                <span className="h-1 w-10 rounded-full bg-fg/20" />
              </div>
            )}
            {title ? (
              <div className={`flex items-start gap-3 px-5 pb-3 ${centered ? 'pt-5' : 'pt-2'}`}>
                <h2 id={titleId} className="flex-1 min-w-0 text-lg font-semibold text-gray-100 leading-snug">{title}</h2>
                {closeButton && (
                  <button
                    type="button"
                    onClick={() => onCloseRef.current?.()}
                    className="-mr-2 -mt-1 w-9 h-9 rounded-full flex items-center justify-center text-gray-400 hover:text-gray-100 hover:bg-fg/5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-act-500/40"
                    aria-label="Fechar"
                  >
                    <X className="w-5 h-5" />
                  </button>
                )}
              </div>
            ) : (
              <div className={centered ? 'h-5' : 'h-2'} />
            )}
          </div>

          <div
            className={`flex-1 min-h-0 overflow-y-auto overscroll-contain px-5 ${bodyClassName}`}
            style={footer ? { paddingBottom: '16px' } : bottomPad}
          >
            {children}
          </div>

          {footer && (
            <div className="flex-shrink-0 px-5 pt-3 border-t border-line/10" style={bottomPad}>
              {footer}
            </div>
          )}
        </div>
      </div>
    </Portal>
  );
}
