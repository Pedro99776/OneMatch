import { useEffect, useRef, useState } from 'react';

const STEPS = [
  { label: 'Curta', text: 'Veja perfis e curta uma foto ou uma resposta. Dá para mandar um comentário junto.' },
  { label: 'Deu match', text: 'Quando o like é mútuo, o Explorar pausa. Vocês têm 48 horas para a primeira mensagem.' },
  { label: 'Converse', text: 'Toda a atenção numa pessoa só. Se não rolar, vocês encerram e o Explorar volta.' },
];

// Tempo de cada trecho da linha (igual ao do CSS)
const SEG = 0.55;

/**
 * Uma linha com três paradas. Ela se desenha uma vez quando aparece na tela.
 * Na horizontal no desktop, na vertical no celular.
 */
export default function HowItWorks() {
  const ref = useRef(null);
  const [drawn, setDrawn] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduce || typeof IntersectionObserver === 'undefined') {
      setDrawn(true);
      return undefined;
    }
    const io = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setDrawn(true);
          io.disconnect();
        }
      },
      { threshold: 0.5 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  return (
    <ol ref={ref} className={`lp-steps grid gap-10 md:grid-cols-3 ${drawn ? 'is-drawn' : ''}`}>
      {STEPS.map(({ label, text }, i) => {
        const delay = { '--d': `${i * SEG}s` };
        return (
          <li key={label} className="relative pl-9 md:pl-0 md:pt-9">
            {i < STEPS.length - 1 && (
              <>
                <svg
                  className="lp-seg absolute hidden md:block left-[6px] top-[5px] h-[2px] w-[calc(100%+2.5rem)] overflow-visible"
                  style={delay}
                  aria-hidden="true"
                >
                  <line className="lp-track" x1="0" y1="1" x2="100%" y2="1" />
                  <line className="lp-draw" x1="0" y1="1" x2="100%" y2="1" pathLength="1" />
                </svg>
                <svg
                  className="lp-seg absolute md:hidden left-[5px] top-[12px] w-[2px] h-[calc(100%+2.5rem)] overflow-visible"
                  style={delay}
                  aria-hidden="true"
                >
                  <line className="lp-track" x1="1" y1="0" x2="1" y2="100%" />
                  <line className="lp-draw" x1="1" y1="0" x2="1" y2="100%" pathLength="1" />
                </svg>
              </>
            )}
            <span className="lp-dot absolute left-0 top-[6px] md:top-0 w-3 h-3 rounded-full" style={delay} aria-hidden="true" />
            <h3 className="text-lg font-semibold text-gray-100 leading-6">{label}</h3>
            <p className="mt-1.5 text-gray-400 leading-relaxed max-w-xs">{text}</p>
          </li>
        );
      })}
    </ol>
  );
}
