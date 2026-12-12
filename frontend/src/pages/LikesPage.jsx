import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Heart, Lock, MessageSquareQuote, Star, User, X, RefreshCw } from 'lucide-react';
import AppLayout from '../components/AppLayout';
import Sheet from '../components/ui/Sheet';
import ProfileDetails from '../components/profile/ProfileDetails';
import MatchScene from '../components/discovery/MatchScene';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { matchingAPI, apiErrorMessage } from '../services/api';
import haptic from '../services/haptics';
import '../styles/likes.css';

const primaryPhoto = (profile) => profile?.photos?.find((p) => p.is_primary)?.image || profile?.photos?.[0]?.image || null;

/** "agora", "há 5 min", "há 3 h", "há 2 dias". */
export function timeAgo(iso, now = Date.now()) {
  const minutes = Math.max(0, Math.floor((now - new Date(iso).getTime()) / 60000));
  if (minutes < 1) return 'agora';
  if (minutes < 60) return `há ${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `há ${hours} h`;
  const days = Math.floor(hours / 24);
  return `há ${days} ${days === 1 ? 'dia' : 'dias'}`;
}

function Tabs({ tab, onChange, counts }) {
  const items = [
    { key: 'recebidas', label: 'Recebidas', count: counts.received },
    { key: 'enviadas', label: 'Enviadas', count: counts.sent },
  ];
  return (
    <div className="inline-flex p-1 rounded-full bg-surface border border-line/10" role="tablist" aria-label="Curtidas">
      {items.map((item) => (
        <button
          key={item.key}
          type="button"
          role="tab"
          aria-selected={tab === item.key}
          onClick={() => onChange(item.key)}
          className={`px-4 py-2 rounded-full text-sm font-semibold transition-colors ${
            tab === item.key ? 'bg-act-500 text-white' : 'text-gray-400 hover:text-gray-100'
          }`}
        >
          {item.label}
          {item.count != null && <span className={`ml-1.5 tabular-nums ${tab === item.key ? 'text-white/80' : 'text-gray-500'}`}>{item.count}</span>}
        </button>
      ))}
    </div>
  );
}

/** Do que a pessoa curtiu e o que escreveu, como no chat. */
function CommentQuote({ item, compact = false }) {
  if (!item.comment) return null;
  return (
    <div className={`rounded-2xl bg-soft ${compact ? 'px-3 py-2' : 'px-4 py-3'}`}>
      {item.target?.type === 'prompt' && (
        <p className="text-[11px] font-semibold text-gray-400 mb-1 truncate">
          Sobre: {item.target.question} <span className="font-normal">{item.target.answer}</span>
        </p>
      )}
      {item.target?.type === 'photo' && !compact && (
        <img src={item.target.image} alt="Sua foto" className="w-16 aspect-[4/5] rounded-lg object-cover mb-2" />
      )}
      <p className={`text-gray-100 break-words ${compact ? 'text-xs line-clamp-2' : 'font-heading text-lg leading-snug'}`}>
        “{item.comment}”
      </p>
    </div>
  );
}

function ReceivedCard({ item, onOpen }) {
  if (!item.visible) {
    return (
      <div className="likes-locked relative aspect-[3/4] rounded-card overflow-hidden" aria-label="Curtida escondida">
        <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-3">
          <span className="w-11 h-11 rounded-full bg-black/25 backdrop-blur flex items-center justify-center mb-2">
            <Lock className="w-5 h-5 text-white" />
          </span>
          <p className="text-xs font-semibold text-white/90">Alguém curtiu você</p>
          <p className="text-[11px] text-white/70 mt-0.5">{timeAgo(item.created_at)}</p>
        </div>
      </div>
    );
  }
  const { profile } = item;
  const photo = primaryPhoto(profile);
  return (
    <button
      type="button"
      onClick={() => onOpen(item)}
      className="relative block w-full aspect-[3/4] rounded-card overflow-hidden bg-surface-2 text-left group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-act-400"
      aria-label={`Ver perfil de ${profile.display_name}`}
    >
      {photo ? (
        <img src={photo} alt="" className="absolute inset-0 w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]" />
      ) : (
        <div className="absolute inset-0 flex items-center justify-center"><User className="w-12 h-12 text-gray-600" /></div>
      )}
      <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/10 to-transparent" />
      <div className="absolute top-2 left-2 flex gap-1.5">
        {item.is_super && (
          <span className="likes-chip"><Star className="w-3 h-3" /> Destaque</span>
        )}
        {item.free_reveal && <span className="likes-chip">Liberada hoje</span>}
      </div>
      <div className="absolute inset-x-0 bottom-0 p-3">
        <p className="font-heading text-lg text-white leading-tight truncate">
          {profile.display_name}{profile.age ? <span className="font-normal">, {profile.age}</span> : null}
        </p>
        {item.comment ? (
          <p className="mt-1 text-xs text-white/85 line-clamp-2 flex gap-1">
            <MessageSquareQuote className="w-3.5 h-3.5 flex-shrink-0 mt-px" /> {item.comment}
          </p>
        ) : (
          <p className="text-xs text-white/70 mt-0.5">{timeAgo(item.created_at)}</p>
        )}
      </div>
    </button>
  );
}

function SentRow({ item, onOpen }) {
  const { profile } = item;
  const photo = primaryPhoto(profile);
  return (
    <li>
      <button
        type="button"
        onClick={() => onOpen(item)}
        className="w-full flex gap-3 p-3 rounded-sheet bg-surface border border-line/10 text-left hover:bg-surface-2 transition-colors"
      >
        <span className="w-14 h-16 rounded-xl overflow-hidden bg-surface-2 flex-shrink-0">
          {photo ? <img src={photo} alt="" className="w-full h-full object-cover" /> : <User className="w-6 h-6 m-auto mt-5 text-gray-500" />}
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-2">
            <span className="font-semibold text-gray-100 truncate">{profile.display_name}{profile.age ? `, ${profile.age}` : ''}</span>
            {item.is_super && <Star className="w-3.5 h-3.5 text-act-400 flex-shrink-0" aria-label="Destaque" />}
          </span>
          <span className="block text-xs text-gray-500 mt-0.5">
            {timeAgo(item.created_at)} · {item.available ? 'esperando resposta' : 'indisponível agora'}
          </span>
          {item.comment && <span className="block text-sm text-gray-300 mt-1.5 line-clamp-2">“{item.comment}”</span>}
        </span>
      </button>
    </li>
  );
}

function Empty({ icon: Icon, title, text, action }) {
  return (
    <div className="text-center py-16 px-6">
      <span className="w-14 h-14 rounded-full bg-surface-2 flex items-center justify-center mx-auto mb-4">
        <Icon className="w-6 h-6 text-gray-400" />
      </span>
      <h2 className="text-xl font-heading text-gray-100">{title}</h2>
      <p className="text-gray-400 mt-2 max-w-xs mx-auto">{text}</p>
      {action}
    </div>
  );
}

export default function LikesPage() {
  const { profile, loadProfile } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const tab = params.get('aba') === 'enviadas' ? 'enviadas' : 'recebidas';
  const [received, setReceived] = useState(null);
  const [sent, setSent] = useState(null);
  const [error, setError] = useState(false);
  const [open, setOpen] = useState(null); // { item, kind: 'received' | 'sent' }
  const [busy, setBusy] = useState(false);
  const [match, setMatch] = useState(null);
  // Confirmação da curtida de volta: "Escrever" espera por ela antes de abrir o chat
  const likeRequestRef = useRef(null);
  const inMatch = !!profile?.has_active_match;

  const load = useCallback(async () => {
    setError(false);
    try {
      const [r, s] = await Promise.all([matchingAPI.getReceivedLikes(), matchingAPI.getSentLikes()]);
      setReceived(r.data);
      setSent(s.data.results);
    } catch {
      setError(true);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const removeReceived = (id) => setReceived((data) => data && ({ ...data, results: data.results.filter((i) => i.id !== id) }));

  /**
   * Curtir de volta: a pessoa já curtiu, então é match. A cena abre na hora
   * e o servidor confirma por trás; se ele recusar, a cena fecha com o aviso.
   */
  const likeBack = async (item) => {
    if (busy || inMatch) return;
    setBusy(true);
    haptic.success();
    setOpen(null);
    setMatch({ profile: item.profile });
    const request = matchingAPI.giveLike(item.profile.user_id);
    likeRequestRef.current = request;
    try {
      const { data } = await request;
      removeReceived(item.id);
      if (!data.is_match) {
        setMatch(null);
        toast.info('Curtida enviada.');
      }
      loadProfile();
    } catch (err) {
      setMatch(null);
      toast.error(apiErrorMessage(err, 'Não foi possível curtir agora.'));
      load();
    } finally {
      setBusy(false);
    }
  };

  const pass = async (item) => {
    setOpen(null);
    removeReceived(item.id);
    try {
      await matchingAPI.givePass(item.profile.user_id);
    } catch {
      load();
    }
  };

  const counts = {
    received: received ? received.results.length : null,
    sent: sent ? sent.length : null,
  };

  let body;
  if (error) {
    body = (
      <Empty
        icon={RefreshCw}
        title="Não deu para carregar"
        text="Verifique sua conexão e tente de novo."
        action={<button type="button" onClick={load} className="btn-secondary mt-6"><span>Tentar de novo</span></button>}
      />
    );
  } else if (tab === 'recebidas') {
    if (!received) {
      body = <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">{[0, 1, 2, 3].map((i) => <div key={i} className="aspect-[3/4] rounded-card bg-surface animate-pulse" />)}</div>;
    } else if (!received.results.length) {
      body = (
        <Empty
          icon={Heart}
          title="Nenhuma curtida por enquanto"
          text="Perfis com fotos e respostas recebem mais curtidas."
          action={<button type="button" onClick={() => navigate('/profile')} className="btn-secondary mt-6"><span>Completar meu perfil</span></button>}
        />
      );
    } else {
      body = (
        <>
          {inMatch && (
            <p className="mb-4 rounded-2xl bg-soft px-4 py-3 text-sm text-gray-200">
              Você está num match. As curtidas ficam guardadas aqui para quando ele terminar.
            </p>
          )}
          <ul className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
            {received.results.map((item) => (
              <li key={item.id}><ReceivedCard item={item} onOpen={(i) => setOpen({ item: i, kind: 'received' })} /></li>
            ))}
          </ul>
          <p className="text-xs text-gray-500 mt-5 text-center max-w-sm mx-auto">
            Destaques e curtidas com mensagem aparecem sempre. Das outras, uma por dia, começando pela mais antiga.
            {received.next_free_tomorrow && ' Amanhã você vê mais uma.'}
          </p>
        </>
      );
    }
  } else if (!sent) {
    body = <div className="space-y-3">{[0, 1, 2].map((i) => <div key={i} className="h-[88px] rounded-sheet bg-surface animate-pulse" />)}</div>;
  } else if (!sent.length) {
    body = (
      <Empty
        icon={Heart}
        title="Você ainda não curtiu ninguém"
        text="Suas curtidas esperando resposta aparecem aqui."
        action={!inMatch && <button type="button" onClick={() => navigate('/discover')} className="btn-secondary mt-6"><span>Ir para o Explorar</span></button>}
      />
    );
  } else {
    body = <ul className="space-y-3">{sent.map((item) => <SentRow key={item.id} item={item} onOpen={(i) => setOpen({ item: i, kind: 'sent' })} />)}</ul>;
  }

  const current = open?.item;
  const footer = open?.kind === 'received' ? (
    <div className="flex gap-3">
      <button type="button" onClick={() => pass(current)} className="btn-secondary !px-5 !py-3 flex-shrink-0" aria-label="Passar">
        <span className="flex items-center justify-center gap-2"><X className="w-5 h-5" /> Passar</span>
      </button>
      <button
        type="button"
        onClick={() => likeBack(current)}
        disabled={inMatch || busy}
        className="flex-1 min-w-0 min-h-[48px] px-4 py-3 rounded-full bg-act-500 text-white font-semibold whitespace-nowrap hover:bg-act-600 transition-colors disabled:opacity-50 flex items-center justify-center gap-2"
      >
        <Heart className="w-5 h-5 fill-current flex-shrink-0" /> Curtir de volta
      </button>
    </div>
  ) : null;

  return (
    <AppLayout width="wide">
      <div className="px-4 md:px-0 pt-2 pb-8">
        <div className="flex flex-wrap items-end justify-between gap-3 mb-5">
          <h1 className="text-[1.75rem] leading-tight font-heading text-gray-100">Curtidas</h1>
          <Tabs tab={tab} counts={counts} onChange={(key) => setParams(key === 'enviadas' ? { aba: 'enviadas' } : {}, { replace: true })} />
        </div>
        {body}
      </div>

      <Sheet
        open={!!open}
        onClose={() => setOpen(null)}
        title={current ? `${current.profile.display_name}${current.profile.age ? `, ${current.profile.age}` : ''}` : ''}
        maxWidth={520}
        footer={footer}
      >
        {current && (
          <div className="space-y-4">
            {current.comment && (
              <div>
                <p className="text-xs font-semibold text-gray-400 mb-2">
                  {open.kind === 'received' ? 'Mandou junto com a curtida' : 'Você mandou'}
                </p>
                <CommentQuote item={current} />
              </div>
            )}
            {open.kind === 'received' && inMatch && (
              <p className="text-sm text-gray-400">Termine o match atual para curtir de volta.</p>
            )}
            <ProfileDetails profile={current.profile} className="-mx-1" />
          </div>
        )}
      </Sheet>

      {match && (
        <MatchScene
          me={profile}
          them={match.profile}
          onChat={async () => {
            try {
              await likeRequestRef.current;
            } catch {
              return; // a cena já fechou com o aviso de erro
            }
            await loadProfile();
            navigate('/chat');
          }}
          onLater={() => {
            setMatch(null);
            loadProfile();
          }}
        />
      )}
    </AppLayout>
  );
}
