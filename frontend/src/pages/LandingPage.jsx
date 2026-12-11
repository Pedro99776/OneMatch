import { Heart, Sparkles, ArrowRight, Users, MessageCircleHeart, X, MapPin, Target, Clock, BadgeCheck, ShieldCheck } from 'lucide-react';
import BrandMark from '../components/BrandMark';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { useState, useEffect } from 'react';
import { useAuth } from '../contexts/AuthContext';

export default function LandingPage() {
  const [isVisible, setIsVisible] = useState(false);
  const { isAuthenticated, loading } = useAuth();
  const navigate = useNavigate();

  useEffect(() => {
    // Se for mobile e não autenticado, vai direto pro login/register
    if (loading) return; // espera o auth carregar antes de decidir
    const isMobile = window.Capacitor && window.Capacitor.isNativePlatform();
    if (isMobile && !isAuthenticated) {
      navigate('/login', { replace: true });
    } else {
      setIsVisible(true);
    }
  }, [navigate, loading, isAuthenticated]);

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
      {/* Fundo */}
      <div className="fixed inset-0 pointer-events-none">
        <div className="absolute top-[-20%] left-[-10%] w-[600px] h-[600px] rounded-full bg-purple-600/10 blur-[120px]" />
        <div className="absolute bottom-[-20%] right-[-10%] w-[500px] h-[500px] rounded-full bg-pink-600/10 blur-[120px]" />
      </div>

      {/* Barra superior */}
      <nav
        className="fixed top-0 left-0 right-0 z-50 glass-strong border-b border-fg/5"
        style={{ paddingTop: 'var(--sat, env(safe-area-inset-top))' }}
      >
        <div className="flex items-center justify-between px-5 sm:px-6 py-3 max-w-6xl mx-auto">
          <BrandMark size={32} nameClassName="text-xl" />
          <div className="flex items-center gap-3">
            <Link to="/login" className="btn-secondary !py-2 !px-4 text-sm">
              <span>Entrar</span>
            </Link>
            <Link to="/register" className="btn-primary !py-2 !px-4 text-sm hidden sm:block">
              <span>Criar conta</span>
            </Link>
          </div>
        </div>
      </nav>

      {/* Destaque */}
      <section
        className="relative z-10 px-6 pb-16 max-w-6xl mx-auto grid lg:grid-cols-[1.1fr_1fr] gap-12 lg:gap-16 items-center"
        style={{ paddingTop: 'calc(var(--sat, env(safe-area-inset-top)) + 7rem)' }}
      >
        <div className={`text-center lg:text-left transition-all duration-1000 ${isVisible ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-8'}`}>
          <div className="inline-flex items-center gap-2 px-4 py-2 rounded-full glass mb-6 text-sm text-gray-400">
            <Sparkles className="w-4 h-4 text-purple-400" />
            <span>Um match por vez</span>
          </div>
          <h1 className="text-5xl md:text-6xl xl:text-7xl font-extrabold font-heading leading-[1.05] mb-6">
            Cada conexão <span className="gradient-text">importa</span>
          </h1>
          <p className="text-lg md:text-xl text-gray-400 max-w-xl mx-auto lg:mx-0 mb-10 leading-relaxed">
            No OneMatch você tem <strong className="text-gray-100">apenas um match por vez</strong>.
            Sem acumular conversas: toda a sua atenção em quem realmente importa.
          </p>
          <div className="flex flex-col sm:flex-row items-center justify-center lg:justify-start gap-4">
            <Link to="/register" className="btn-primary text-lg !px-8 !py-4 group">
              <span className="flex items-center gap-2">
                Começar agora
                <ArrowRight className="w-5 h-5 transition-transform group-hover:translate-x-1" />
              </span>
            </Link>
            <Link to="/login" className="btn-secondary text-lg !px-8 !py-4">
              <span>Já tenho conta</span>
            </Link>
          </div>
        </div>

        {/* Prévia do app */}
        <div className={`relative mx-auto w-full max-w-[340px] transition-all duration-1000 delay-200 ${isVisible ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-8'}`} aria-hidden="true">
          <div className="absolute -inset-6 rounded-[2.5rem] gradient-bg opacity-20 blur-3xl" />
          <div className="relative">
          <div className="absolute inset-0 rounded-3xl bg-surface-2 border border-line/15 rotate-[-6deg] scale-[0.96] translate-y-2" />
          <div className="theme-dark relative rounded-3xl overflow-hidden aspect-[4/5] shadow-soft border border-white/10 bg-gradient-to-br from-purple-500 via-fuchsia-500 to-orange-400">
            <div className="absolute inset-0 flex items-center justify-center">
              <Heart className="w-28 h-28 text-white/25 fill-white/20" />
            </div>
            <div className="absolute inset-x-0 bottom-0 h-2/3 bg-gradient-to-t from-black/85 via-black/40 to-transparent" />
            <div className="absolute top-5 left-5 px-4 py-1 rounded-xl border-4 border-green-400 text-green-400 font-black text-2xl rotate-[-12deg] tracking-wider bg-black/10">
              CURTI
            </div>
            <div className="absolute bottom-0 inset-x-0 p-5 text-left">
              <p className="text-2xl font-bold font-heading text-white flex items-center gap-2">
                Marina, 27 <BadgeCheck className="w-5 h-5 text-sky-400" />
              </p>
              <p className="text-sm text-white/85 flex items-center gap-1.5 mt-1"><MapPin className="w-4 h-4 text-purple-300" /> a 3 km</p>
              <div className="mt-3 rounded-2xl bg-white/10 backdrop-blur-md border border-white/15 p-3">
                <p className="text-[11px] font-semibold text-purple-200">Um domingo perfeito pra mim é...</p>
                <p className="text-sm text-white">Trilha cedo e café sem pressa.</p>
              </div>
            </div>
          </div>
          </div>
          <div className="relative flex items-center justify-center gap-4 mt-5">
            <span className="w-14 h-14 rounded-full bg-surface border border-fg/10 shadow-soft flex items-center justify-center text-red-500"><X className="w-6 h-6" strokeWidth={2.5} /></span>
            <span className="w-14 h-14 rounded-full gradient-bg shadow-soft flex items-center justify-center text-white"><Heart className="w-6 h-6 fill-white" /></span>
          </div>
        </div>
      </section>

      {/* Como funciona */}
      <section className="relative z-10 px-6 py-16 max-w-6xl mx-auto">
        <h2 className="text-3xl md:text-4xl font-bold text-center mb-3 font-heading">Como funciona</h2>
        <p className="text-center text-gray-400 mb-12 max-w-xl mx-auto">
          Simples e intencional. Três passos para uma conexão de verdade.
        </p>

        <div className="grid md:grid-cols-3 gap-6">
          {[
            { icon: Users, tone: 'bg-purple-500/15 text-purple-400', title: 'Explore perfis', desc: 'Veja quem combina com você e curta quem te interessar. Dá até para curtir uma foto ou resposta com um comentário.' },
            { icon: Heart, tone: 'bg-pink-500/15 text-pink-400', title: 'Match único', desc: 'Quando o like é mútuo, vocês dão match. E ele é o seu único match enquanto durar.' },
            { icon: MessageCircleHeart, tone: 'bg-purple-500/15 text-purple-400', title: 'Converse de verdade', desc: 'Toda a sua atenção numa pessoa. Nada de 50 conversas abertas.' },
          ].map(({ icon: Icon, tone, title, desc }, i) => (
            <div key={title} className={`card p-7 transition-all duration-700 ${isVisible ? 'animate-fade-in-up' : 'opacity-0'}`} style={{ animationDelay: `${i * 0.12}s` }}>
              <div className="flex items-center gap-3 mb-4">
                <span className={`w-12 h-12 rounded-2xl flex items-center justify-center ${tone}`}><Icon className="w-6 h-6" /></span>
                <span className="text-sm font-semibold text-gray-500">Passo {i + 1}</span>
              </div>
              <h3 className="text-xl font-semibold mb-2 text-gray-100">{title}</h3>
              <p className="text-gray-400 leading-relaxed">{desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Diferenciais */}
      <section className="relative z-10 px-6 py-16 max-w-4xl mx-auto">
        <div className="glass-strong rounded-3xl p-8 md:p-12">
          <h2 className="text-2xl md:text-3xl font-bold font-heading mb-8">
            Por que o <span className="gradient-text">OneMatch</span>?
          </h2>
          <div className="grid sm:grid-cols-2 gap-4">
            {[
              { icon: Target, title: 'Foco total', desc: 'Um match por vez. Toda a sua atenção em quem importa.' },
              { icon: Clock, title: 'Conversas que acontecem', desc: 'Vocês têm 48 horas para a primeira mensagem. Nada de match esquecido.' },
              { icon: ShieldCheck, title: 'Mais segurança', desc: 'Selo de verificado, bloqueio e denúncia a um toque.' },
              { icon: Sparkles, title: 'Intenção', desc: 'Cada like é pensado e cada match é valorizado.' },
            ].map(({ icon: Icon, title, desc }) => (
              <div key={title} className="flex gap-4 p-4 rounded-xl hover:bg-fg/[0.03] transition-colors">
                <span className="w-10 h-10 rounded-xl bg-purple-500/10 text-purple-400 flex items-center justify-center flex-shrink-0"><Icon className="w-5 h-5" /></span>
                <div>
                  <h3 className="font-semibold mb-1 text-gray-100">{title}</h3>
                  <p className="text-sm text-gray-400">{desc}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Chamada final */}
      <section className="relative z-10 px-6 py-16 text-center max-w-3xl mx-auto">
        <BrandMark size={64} showName={false} className="mb-6 animate-float" />
        <h2 className="text-3xl md:text-4xl font-bold mb-4 font-heading">
          Pronto para encontrar <span className="gradient-text">sua pessoa</span>?
        </h2>
        <p className="text-gray-400 mb-8 text-lg">
          Crie seu perfil em poucos minutos. É grátis.
        </p>
        <Link to="/register" className="btn-primary text-lg !px-10 !py-4">
          <span>Criar minha conta</span>
        </Link>
      </section>

      {/* Rodapé */}
      <footer
        className="relative z-10 border-t border-line/15 py-8 px-6"
        style={{ paddingBottom: 'calc(var(--sab, env(safe-area-inset-bottom)) + 32px)' }}
      >
        <div className="max-w-6xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-4">
          <BrandMark size={24} nameClassName="text-base" />
          <p className="text-sm text-gray-500">© {new Date().getFullYear()} OneMatch. Cada conexão importa.</p>
        </div>
      </footer>
    </div>
  );
}
