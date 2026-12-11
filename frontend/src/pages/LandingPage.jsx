import { Link, Navigate, useNavigate } from 'react-router-dom';
import { useState, useEffect } from 'react';
import BrandMark from '../components/BrandMark';
import ProfilePreviewCard from '../components/landing/ProfilePreviewCard';
import HowItWorks from '../components/landing/HowItWorks';
import ChatPreview from '../components/landing/ChatPreview';
import { useAuth } from '../contexts/AuthContext';
import '../styles/landing.css';

const REASONS = [
  { title: 'Um match por vez', text: 'Enquanto ele dura, o Explorar pausa. Ninguém fica na fila esperando.' },
  { title: '48 horas para começar', text: 'Depois do match, vocês têm dois dias para mandar a primeira mensagem.' },
  { title: '10 curtidas por dia', text: 'Dá tempo de ler o perfil inteiro antes de curtir.' },
  { title: 'Curtida com contexto', text: 'Curta uma foto ou uma resposta e diga o que chamou sua atenção.' },
  { title: 'Segurança a um toque', text: 'Selo de verificado, bloqueio e denúncia sempre por perto.' },
];

export default function LandingPage() {
  const [scrolled, setScrolled] = useState(false);
  const { isAuthenticated, loading } = useAuth();
  const navigate = useNavigate();

  useEffect(() => {
    // No app (Capacitor) e sem login, vai direto para o login
    if (loading) return; // espera o auth carregar antes de decidir
    const isMobile = window.Capacitor && window.Capacitor.isNativePlatform();
    if (isMobile && !isAuthenticated) {
      navigate('/login', { replace: true });
    }
  }, [navigate, loading, isAuthenticated]);

  // Barra superior ganha a borda depois que a página rola
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  // Redireciona usuário autenticado para /discover (web e mobile)
  // DEVE FICAR APÓS OS HOOKS PARA EVITAR ERRO DO REACT (Rendered fewer hooks)
  if (!loading && isAuthenticated) {
    return <Navigate to="/discover" replace />;
  }

  const isMobile = window.Capacitor && window.Capacitor.isNativePlatform();

  // No mobile, enquanto carrega ou se for redirecionar para o login, esconde a tela da web
  if (isMobile && (loading || !isAuthenticated)) {
    return <div className="min-h-dvh bg-canvas" />;
  }

  return (
    <div className="min-h-dvh bg-canvas overflow-x-hidden">
      {/* Barra superior */}
      <nav
        className={`fixed top-0 left-0 right-0 z-50 bg-canvas border-b transition-colors ${scrolled ? 'border-line/10' : 'border-transparent'}`}
        style={{ paddingTop: 'var(--sat, env(safe-area-inset-top))' }}
      >
        <div className="flex items-center justify-between px-5 sm:px-6 h-16 max-w-6xl mx-auto">
          <Link to="/" aria-label="OneMatch, página inicial">
            <BrandMark size={30} nameClassName="text-xl" />
          </Link>
          <Link to="/login" className="text-sm font-semibold text-gray-300 hover:text-gray-100 transition-colors">
            Entrar
          </Link>
        </div>
      </nav>

      {/* Destaque */}
      <section
        className="lp-enter px-6 pb-20 max-w-6xl mx-auto grid lg:grid-cols-[1.1fr_1fr] gap-14 lg:gap-20 items-center"
        style={{ paddingTop: 'calc(var(--sat, env(safe-area-inset-top)) + 7rem)' }}
      >
        <div>
          <h1 className="font-heading text-5xl sm:text-6xl xl:text-7xl leading-[1.02] tracking-tight text-gray-100 max-w-[11ch]">
            Uma pessoa de cada vez.
          </h1>
          <p className="mt-6 text-lg md:text-xl text-gray-400 max-w-lg leading-relaxed">
            No OneMatch você tem um match por vez. Quando ele acontece, o Explorar
            pausa e a conversa fica só entre vocês dois.
          </p>
          <div className="mt-10 flex flex-wrap items-center gap-x-8 gap-y-4">
            <Link to="/register" className="btn-primary text-base !px-8 !py-3.5">
              <span>Criar conta</span>
            </Link>
            <Link to="/login" className="text-base font-semibold text-act-400 hover:text-act-300 transition-colors">
              Já tenho conta
            </Link>
          </div>
        </div>

        <ProfilePreviewCard className="w-full max-w-[340px] mx-auto lg:mr-0" />
      </section>

      {/* Como funciona */}
      <section className="px-6 py-20 max-w-6xl mx-auto">
        <h2 className="font-heading text-3xl md:text-4xl text-gray-100 mb-12">Como funciona</h2>
        <HowItWorks />
      </section>

      {/* Por que o OneMatch */}
      <section className="px-6 py-20 max-w-6xl mx-auto grid lg:grid-cols-[1fr_minmax(0,380px)] gap-14 lg:gap-20 items-center">
        <div>
          <h2 className="font-heading text-3xl md:text-4xl text-gray-100 mb-8">Por que o OneMatch?</h2>
          <ul className="divide-y divide-line/10 border-y border-line/10 max-w-xl">
            {REASONS.map(({ title, text }) => (
              <li key={title} className="py-4 sm:grid sm:grid-cols-[13rem_1fr] sm:gap-6">
                <p className="font-semibold text-gray-100">{title}</p>
                <p className="mt-1 sm:mt-0 text-gray-400 leading-relaxed">{text}</p>
              </li>
            ))}
          </ul>
        </div>
        <ChatPreview className="w-full max-w-[380px] mx-auto lg:mr-0" />
      </section>

      {/* Chamada final: faixa vinho de ponta a ponta */}
      <section className="bg-moment py-20 md:py-24 mt-10">
        <div className="max-w-6xl mx-auto px-6 flex flex-col md:flex-row md:items-end md:justify-between gap-8">
          <h2 className="font-heading text-4xl md:text-5xl leading-tight text-white max-w-xl">
            Crie seu perfil.{' '}
            <span className="text-[#f7c6cf]">Leva poucos minutos e é grátis.</span>
          </h2>
          <Link
            to="/register"
            className="self-start md:self-auto inline-flex items-center justify-center rounded-full bg-white px-8 py-3.5 font-semibold text-[#5a1530] hover:bg-[#f7c6cf] transition-colors"
          >
            Criar conta
          </Link>
        </div>
      </section>

      {/* Rodapé */}
      <footer
        className="py-8"
        style={{ paddingBottom: 'calc(var(--sab, env(safe-area-inset-bottom)) + 32px)' }}
      >
        <div className="max-w-6xl mx-auto px-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <BrandMark size={22} nameClassName="text-base" />
          <p className="text-sm text-gray-500">© {new Date().getFullYear()} OneMatch. Uma pessoa de cada vez.</p>
        </div>
      </footer>
    </div>
  );
}
