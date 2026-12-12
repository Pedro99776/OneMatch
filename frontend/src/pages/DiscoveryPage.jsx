import { useState, useEffect, useCallback, useReducer, useRef } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { RefreshCw, Info, SlidersHorizontal, PauseCircle, AlertCircle, User } from 'lucide-react';
import { discoveryAPI, matchingAPI, safetyAPI, apiErrorMessage } from '../services/api';
import { onNotification } from '../services/notifications';
import { getUnseenEndedMatch, markEndedMatchSeen } from '../services/endedMatch';
import { chatCache, prefetchChat } from '../services/chatCache';
import { haptic } from '../services/haptics';
import { markExploreUnlocked } from '../components/nav/useNavItems';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import AppLayout from '../components/AppLayout';
import FiltersSheet from '../components/discovery/FiltersSheet';
import FullProfileView, { SafetyActions } from '../components/discovery/FullProfileView';
import FeedActions from '../components/discovery/FeedActions';
import SwipeCard from '../components/discovery/SwipeCard';
import LikeCommentSheet from '../components/discovery/LikeCommentSheet';
import MatchScene from '../components/discovery/MatchScene';
import LikeDots from '../components/discovery/LikeDots';
import ShortcutsHelp from '../components/discovery/ShortcutsHelp';
import { DAILY_LIKES, likesUsedToday, setLikesUsedToday } from '../components/discovery/dailyLikes';
import ProfileDetails, { primaryPhoto } from '../components/profile/ProfileDetails';
import { useMediaQuery } from '../hooks/useMediaQuery';
import MatchEndedScreen from '../components/chat/MatchEndedScreen';
import ReportModal from '../components/safety/ReportModal';
import Sheet from '../components/ui/Sheet';
import { CardSkeleton, Skeleton } from '../components/ui/Skeleton';
import '../styles/discovery.css';

// Cache em memória: mantém a pilha de cards ao trocar de aba
let cachedProfiles = [];
let cachedCurrentIndex = 0;
let cachedRelaxed = false;
let cacheTimestamp = 0;
const CACHE_TTL = 10 * 60 * 1000;
let cacheEpoch = 0; // muda a cada logout: respostas antigas são descartadas
// Só a busca mais recente do feed vale: uma resposta atrasada trocaria a pilha
// embaixo do dedo da pessoa (o toque iria para outro perfil)
let feedSeq = 0;
const SKIPPED = Symbol('fila descartada');

// O Explorar estava pausado por um match (sobrevive à troca de tela):
// quando o match acaba, a volta é avisada uma vez
let sawActiveMatch = false;

// Rede de segurança da saída do card: se ele não avisar, avança assim mesmo
const EXIT_FALLBACK_MS = 600;

// Coração de traço único do logo (desenhado uma vez no fim da pilha)
const HEART = 'M57.5 91C55 89.3 52.5 87.6 50 86C22 66 8 50 10 33C12 18 26 10 38 12C46 13 50 20 50 27C50 20 54 13 62 12C74 10 88 18 90 33C92 50 78 66 50 86C47.5 87.6 45 89.3 42.5 91';

// Fotos já pré-carregadas (persiste entre renders)
const imageCache = new Map();
const MAX_IMAGE_CACHE_SIZE = 100;

function setImageCache(url, status) {
  if (!url) return;
  imageCache.delete(url);
  imageCache.set(url, status);
  while (imageCache.size > MAX_IMAGE_CACHE_SIZE) imageCache.delete(imageCache.keys().next().value);
}

function preloadProfileImages(allProfiles, startFrom) {
  allProfiles.slice(startFrom, startFrom + 8).forEach((p) => {
    (p.photos || []).forEach((photo) => {
      if (!photo.image || imageCache.has(photo.image)) return;
      setImageCache(photo.image, 'loading');
      const img = new window.Image();
      img.onload = () => setImageCache(photo.image, 'ready');
      img.onerror = () => setImageCache(photo.image, 'error');
      img.src = photo.image;
    });
  });
}

export function clearDiscoveryCache() {
  cacheEpoch++;
  cachedProfiles = [];
  cachedCurrentIndex = 0;
  cachedRelaxed = false;
  cacheTimestamp = 0;
  sawActiveMatch = false;
  imageCache.clear();
}

/** A outra pessoa do match guardado no chatCache. */
function matchPartnerOf(myId) {
  const match = chatCache.match;
  if (!match) return null;
  return match.user_1_id !== myId ? match.profile_user_1 : match.profile_user_2;
}

const isTyping = (target) => !!target?.closest?.('input, textarea, select, [contenteditable="true"]');

export default function DiscoveryPage() {
  const { user, profile, loadProfile, updateProfile } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const toast = useToast();

  const [profiles, setProfiles] = useState(cachedProfiles);
  const [currentIndex, setCurrentIndex] = useState(cachedCurrentIndex);
  const [isLoading, setIsLoading] = useState(cachedProfiles.length === 0);
  const [isFetchingMore, setIsFetchingMore] = useState(false);
  const [hasMoreProfiles, setHasMoreProfiles] = useState(true);
  const [relaxed, setRelaxed] = useState(cachedRelaxed);
  const [paused, setPaused] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [limitReached, setLimitReached] = useState(false);
  const [matchLocked, setMatchLocked] = useState(false);
  const [swipeDirection, setSwipeDirection] = useState(null);
  const [showMatch, setShowMatch] = useState(null); // { profile, comment }
  const [showFullProfile, setShowFullProfile] = useState(false);
  const [showFilters, setShowFilters] = useState(false);
  const [showShortcuts, setShowShortcuts] = useState(false);
  const [commentTarget, setCommentTarget] = useState(null);
  const [reportTarget, setReportTarget] = useState(null);
  const [blockTarget, setBlockTarget] = useState(null);
  const [ended, setEnded] = useState(null);
  const [, refreshPartner] = useReducer((n) => n + 1, 0);

  const myId = profile?.user_id;
  const [likesUsed, setLikesUsed] = useState(() => likesUsedToday(myId));

  const isDesktop = useMediaQuery('(min-width: 1024px)');
  const animatingRef = useRef(false);
  // Curtidas e passadas vão ao servidor uma de cada vez. Se uma curtida virar
  // match, o que estava na fila nem é enviado: ninguém curte outra pessoa
  // enquanto a cena do match está chegando.
  const actionChainRef = useRef(Promise.resolve());
  const matchedRef = useRef(false);
  const enqueue = (send) => {
    const run = actionChainRef.current.then(() => (matchedRef.current ? SKIPPED : send()));
    actionChainRef.current = run.catch(() => {});
    return run;
  };
  const exitTimerRef = useRef(null);
  const profilesRef = useRef(profiles);
  profilesRef.current = profiles;
  const currentPhotoRef = useRef(null);
  const comingBackRef = useRef(false);
  const lastMatchRef = useRef(null);
  const lastBlockRef = useRef(null);
  if (blockTarget) lastBlockRef.current = blockTarget;

  const currentProfile = profiles[currentIndex];

  const setIndex = useCallback((updater) => {
    setCurrentIndex((prev) => {
      const next = typeof updater === 'function' ? updater(prev) : updater;
      cachedCurrentIndex = next;
      return next;
    });
  }, []);

  // ------------------------------------------------------------------ likes do dia

  useEffect(() => {
    setLikesUsed(likesUsedToday(myId));
    // Virada do dia com o app aberto: relê ao voltar para a tela
    const onVisible = () => {
      if (document.visibilityState === 'visible') setLikesUsed(likesUsedToday(myId));
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [myId]);

  const countLikes = (used) => {
    setLikesUsedToday(myId, used);
    setLikesUsed(Math.min(DAILY_LIKES, used));
  };

  // ------------------------------------------------------------------ feed

  const applyFeed = (data, { append }) => {
    const results = Array.isArray(data) ? data : data.results || [];
    setRelaxed(!!data.relaxed_filters);
    cachedRelaxed = !!data.relaxed_filters;
    setPaused(!!data.paused);
    if (!append) {
      setProfiles(results);
      cachedProfiles = results;
      setIndex(0);
      setHasMoreProfiles(results.length > 0);
      preloadProfileImages(results, 0);
      return;
    }
    if (!results.length) {
      setHasMoreProfiles(false);
      return;
    }
    setProfiles((prev) => {
      const seen = new Set(prev.map((p) => p.user_id));
      const fresh = results.filter((p) => !seen.has(p.user_id));
      if (!fresh.length) {
        setHasMoreProfiles(false);
        return prev;
      }
      const updated = [...prev, ...fresh];
      cachedProfiles = updated;
      preloadProfileImages(updated, prev.length);
      return updated;
    });
  };

  const loadFeed = useCallback(async (force = false) => {
    if (!force && cachedProfiles.length > 0 && Date.now() - cacheTimestamp < CACHE_TTL) {
      setProfiles(cachedProfiles);
      setIndex(cachedCurrentIndex);
      setIsLoading(false);
      return;
    }
    setIsLoading(true);
    setLoadError(false);
    const epoch = cacheEpoch;
    const seq = ++feedSeq;
    const current = () => epoch === cacheEpoch && seq === feedSeq;
    try {
      const { data } = await discoveryAPI.getFeed();
      if (!current()) return;
      applyFeed(data, { append: false });
      cacheTimestamp = Date.now();
    } catch {
      if (current()) setLoadError(true);
    } finally {
      if (current()) setIsLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [setIndex]);

  const fetchMoreProfiles = useCallback(async () => {
    if (isFetchingMore || !hasMoreProfiles) return;
    setIsFetchingMore(true);
    const epoch = cacheEpoch;
    try {
      // Não repete quem já está na pilha (visto ou na fila)
      const { data } = await discoveryAPI.getFeed(profilesRef.current.map((p) => p.user_id));
      if (epoch !== cacheEpoch) return;
      applyFeed(data, { append: true });
    } catch {
      // tenta de novo na próxima vez que a pilha estiver acabando
    } finally {
      setIsFetchingMore(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isFetchingMore, hasMoreProfiles]);

  // Busca mais quando faltam 3 cards
  useEffect(() => {
    const remaining = profiles.length - currentIndex;
    if (profiles.length > 0 && remaining <= 3 && hasMoreProfiles) fetchMoreProfiles();
  }, [currentIndex, profiles.length, hasMoreProfiles, fetchMoreProfiles]);

  useEffect(() => {
    if (profiles.length) preloadProfileImages(profiles, currentIndex);
  }, [profiles, currentIndex]);

  const announceBack = useCallback(() => {
    if (!comingBackRef.current) return;
    comingBackRef.current = false;
    toast.info('Explorar voltou', { id: 'explore-back' });
  }, [toast]);

  // Carga inicial + aviso de match encerrado pela outra pessoa.
  // Se o Explorar estava pausado por um match, avisa que voltou (uma vez).
  const hasActiveMatch = !!profile?.has_active_match;
  useEffect(() => {
    if (hasActiveMatch) {
      sawActiveMatch = true;
      return undefined;
    }
    // Voltou de um match: visto aqui antes, ou avisado pelo chat ao encerrar
    if (sawActiveMatch || location.state?.matchEnded) {
      sawActiveMatch = false;
      comingBackRef.current = true;
      if (location.state?.matchEnded) navigate(location.pathname, { replace: true, state: null });
    }
    loadFeed();
    let alive = true;
    getUnseenEndedMatch().then((info) => {
      if (!alive) return;
      // Quem foi pego de surpresa vê a explicação primeiro; o aviso vem depois
      if (info) {
        comingBackRef.current = true;
        setEnded(info);
      } else announceBack();
    });
    return () => { alive = false; };
  }, [hasActiveMatch, loadFeed, announceBack]);

  // Explorar pausado: nome e foto do match vêm da conversa guardada
  useEffect(() => {
    if (!hasActiveMatch || chatCache.match) return undefined;
    let alive = true;
    prefetchChat().then(() => { if (alive) refreshPartner(); });
    return () => { alive = false; };
  }, [hasActiveMatch]);

  // Saiu da tela no meio da saída do card: o card já foi decidido
  useEffect(() => () => {
    if (exitTimerRef.current) {
      clearTimeout(exitTimerRef.current);
      exitTimerRef.current = null;
      cachedCurrentIndex += 1;
    }
  }, []);

  // ------------------------------------------------------------------ notificações em tempo real

  const showMatchFromServer = useCallback(async () => {
    try {
      const resp = await matchingAPI.getCurrentMatch();
      const m = resp.status === 200 ? resp.data : null;
      if (m?.id) {
        matchedRef.current = true;
        setMatchLocked(true);
        setShowMatch({ profile: m.user_1_id === myId ? m.profile_user_2 : m.profile_user_1, comment: null });
      }
    } finally {
      await loadProfile();
    }
  }, [loadProfile, myId]);

  const notificationHandlerRef = useRef(null);
  notificationHandlerRef.current = async (data) => {
    if (data.type === 'match_created' && !showMatch) {
      await showMatchFromServer();
    } else if (data.type === 'match_ended') {
      await loadProfile();
      if (data.ended_by !== myId) {
        const info = await getUnseenEndedMatch();
        if (info) {
          comingBackRef.current = true;
          setEnded(info);
        }
      }
    }
  };

  // Canal de avisos único do app (aberto no login)
  useEffect(() => onNotification((data) => notificationHandlerRef.current?.(data)), []);

  // ------------------------------------------------------------------ ações

  /** O card terminou de sair: mostra o próximo. */
  const finishExit = useCallback(() => {
    if (!exitTimerRef.current) return;
    clearTimeout(exitTimerRef.current);
    exitTimerRef.current = null;
    setSwipeDirection(null);
    setIndex((prev) => prev + 1);
    animatingRef.current = false;
  }, [setIndex]);

  const advance = (direction) => {
    setSwipeDirection(direction);
    clearTimeout(exitTimerRef.current);
    exitTimerRef.current = setTimeout(finishExit, EXIT_FALLBACK_MS);
  };

  /**
   * Like otimista: o card avança e a bolinha apaga na hora; o servidor confirma
   * em segundo plano, na fila (ver enqueue). O servidor garante o Match Único
   * (trava no banco); a fila garante que nada sai depois de um match.
   */
  const handleLike = async (isSuperLike = false, comment = null, target = currentProfile) => {
    if (!target || matchLocked || limitReached || animatingRef.current) return;
    animatingRef.current = true;
    const likedProfile = target;
    // Destaque sobe; like normal vai para a direita
    advance(isSuperLike ? 'up' : 'right');
    // A bolinha apaga no toque; se a curtida não valer, volta
    countLikes(likesUsedToday(myId) + 1);
    const giveBack = () => countLikes(Math.max(0, likesUsedToday(myId) - 1));

    try {
      const result = await enqueue(() => matchingAPI.giveLike(likedProfile.user_id, isSuperLike, comment));
      if (result === SKIPPED) {
        giveBack(); // veio um match antes: esta curtida nunca saiu
        return;
      }
      const { data } = result;
      if (data.is_match) {
        matchedRef.current = true;
        setMatchLocked(true);
        lastMatchRef.current = likedProfile;
        setShowMatch({ profile: likedProfile, comment });
        loadProfile();
      }
    } catch (err) {
      const code = err.response?.data?.code;
      if (code !== 'daily_limit') giveBack(); // o like não valeu
      if (code === 'has_active_match') {
        matchedRef.current = true;
        setMatchLocked(true);
        await loadProfile();
        navigate('/chat');
      } else if (code === 'daily_limit') {
        // O like não valeu: devolve o card para a pessoa não perder o perfil
        setLimitReached(true);
        countLikes(DAILY_LIKES);
        setProfiles((prev) => {
          const without = prev.filter((p) => p.user_id !== likedProfile.user_id);
          const idx = Math.min(cachedCurrentIndex, without.length);
          const updated = [...without.slice(0, idx), likedProfile, ...without.slice(idx)];
          cachedProfiles = updated;
          return updated;
        });
        toast.error(err.response.data.message || 'Você usou todos os likes de hoje.');
      } else if (!err.response) {
        toast.error('Sem conexão: o like não foi enviado.');
      }
      // target_unavailable: o perfil saiu do ar, o próximo card já está na tela
    }
  };

  const handlePass = () => {
    if (!currentProfile || matchLocked || animatingRef.current) return;
    animatingRef.current = true;
    const passedId = currentProfile.user_id;
    enqueue(() => matchingAPI.givePass(passedId)).catch(() => {});
    advance('left');
  };

  /** Arrasto do card: devolve false quando a ação não pode acontecer (o card volta). */
  const handleSwipe = (direction) => {
    if (!currentProfile || matchLocked || animatingRef.current) return false;
    if (direction === 'right') {
      if (limitReached) {
        toast.info('Você usou seus likes de hoje. Eles voltam à meia-noite.', { id: 'daily-limit' });
        return false;
      }
      handleLike(false);
    } else {
      handlePass();
    }
    return true;
  };

  const likesBlocked = limitReached || matchLocked;
  const commentLike = likesBlocked ? null : setCommentTarget;

  /** Atalho C: curte a primeira resposta (ou a foto na tela) com comentário. */
  const openCommentShortcut = () => {
    if (!currentProfile || likesBlocked || animatingRef.current) return;
    const prompt = currentProfile.prompts?.[0];
    if (prompt) {
      setCommentTarget({ kind: 'prompt', id: prompt.id, question: prompt.question, answer: prompt.answer });
      return;
    }
    const photo = currentPhotoRef.current;
    if (photo) setCommentTarget({ kind: 'photo', id: photo.id, image: photo.image });
  };

  // Teclado: ← passa, → curte; no computador, C comenta e ? mostra os atalhos.
  // Esc fecha as janelas (cada janela cuida do próprio Esc).
  const keyHandlerRef = useRef(null);
  keyHandlerRef.current = (e) => {
    if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || isTyping(e.target)) return;
    if (ended || showMatch || hasActiveMatch) return;
    if (showFullProfile || showFilters || showShortcuts || commentTarget || reportTarget || blockTarget) return;
    if (e.key === '?' && isDesktop) {
      e.preventDefault();
      setShowShortcuts(true);
      return;
    }
    if (!currentProfile) return;
    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      handleSwipe('left');
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      handleSwipe('right');
    } else if ((e.key === 'c' || e.key === 'C') && isDesktop) {
      e.preventDefault();
      openCommentShortcut();
    }
  };
  useEffect(() => {
    const onKey = (e) => keyHandlerRef.current?.(e);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const removeFromStack = (userId) => {
    setProfiles((prev) => {
      const idx = prev.findIndex((p) => p.user_id === userId);
      if (idx === -1) return prev;
      const updated = prev.filter((p) => p.user_id !== userId);
      cachedProfiles = updated;
      if (idx < cachedCurrentIndex) setIndex((i) => Math.max(0, i - 1));
      return updated;
    });
  };

  const handleBlock = async () => {
    const target = blockTarget;
    try {
      await safetyAPI.block(target.user_id);
      setBlockTarget(null);
      setShowFullProfile(false);
      removeFromStack(target.user_id);
      toast.success(`${target.display_name} foi bloqueado(a).`);
    } catch (err) {
      toast.error(apiErrorMessage(err));
    }
  };

  const handleReported = ({ blocked }) => {
    const target = reportTarget;
    setReportTarget(null);
    setShowFullProfile(false);
    if (blocked) removeFromStack(target.user_id);
    else handlePass();
    toast.success('Denúncia enviada. Obrigado por avisar.');
  };

  const handleSaveFilters = async (data) => {
    const result = await updateProfile(data);
    if (result.success) {
      setShowFilters(false);
      setLimitReached(false);
      loadFeed(true);
    }
    return result;
  };

  const resumeFromPause = async () => {
    const result = await updateProfile({ is_paused: false });
    if (result.success) {
      toast.success('Você voltou a aparecer no feed.');
      loadFeed(true);
    } else {
      toast.error('Não foi possível sair da pausa.');
    }
  };

  // ------------------------------------------------------------------ telas especiais

  if (ended) {
    return (
      <MatchEndedScreen
        ended={ended}
        onContinue={async () => {
          await markEndedMatchSeen(ended.id);
          markExploreUnlocked();
          setEnded(null);
          announceBack();
        }}
      />
    );
  }

  if (showMatch) {
    return (
      <MatchScene
        me={profile}
        them={showMatch.profile}
        comment={showMatch.comment}
        onChat={async () => {
          await loadProfile();
          navigate('/chat');
        }}
        onLater={() => {
          setShowMatch(null);
          loadProfile();
        }}
      />
    );
  }

  if (hasActiveMatch) {
    const partner = matchPartnerOf(myId) || lastMatchRef.current;
    const partnerPhoto = primaryPhoto(partner);
    const partnerName = partner?.display_name;
    return (
      <AppLayout disableScroll>
        <div className="flex-1 flex flex-col items-center justify-center px-6 text-center animate-fade-swap">
          <div className="w-24 h-24 rounded-full overflow-hidden bg-surface-2 border border-line/10 flex items-center justify-center mb-6">
            {partnerPhoto ? (
              <img src={partnerPhoto} alt={partnerName || ''} className="w-full h-full object-cover" />
            ) : (
              <User className="w-10 h-10 text-gray-500" aria-hidden="true" />
            )}
          </div>
          <h2 className="text-2xl font-semibold text-gray-100 mb-2">Explorar pausado.</h2>
          <p className="text-gray-300 text-[17px] mb-2 max-w-sm">
            {partnerName ? (
              <>Você está conversando com <span className="font-heading font-semibold text-gray-100">{partnerName}</span>.</>
            ) : 'Você está conversando com seu match.'}
          </p>
          <p className="text-sm text-gray-500 mb-8 max-w-xs">Novos perfis voltam quando o match terminar.</p>
          <button onClick={() => navigate('/chat')} className="btn-primary">
            <span>{partnerName ? `Ir para a conversa com ${partnerName}` : 'Ir para a conversa'}</span>
          </button>
        </div>
      </AppLayout>
    );
  }

  // ------------------------------------------------------------------ feed

  const blockShown = blockTarget || lastBlockRef.current;
  const overlays = (
    <>
      <FiltersSheet open={showFilters} profile={profile} onClose={() => setShowFilters(false)} onSave={handleSaveFilters} />
      <LikeCommentSheet
        open={!!commentTarget && !!currentProfile}
        target={currentProfile ? commentTarget : null}
        name={currentProfile?.display_name}
        onCancel={() => setCommentTarget(null)}
        onSend={(comment) => {
          const target = currentProfile;
          setCommentTarget(null);
          setShowFullProfile(false);
          // O card sai sozinho para a direita
          handleLike(false, comment, target);
        }}
      />
      {isDesktop && <ShortcutsHelp open={showShortcuts} onClose={() => setShowShortcuts(false)} />}
      {reportTarget && (
        <ReportModal userId={reportTarget.user_id} name={reportTarget.display_name} onClose={() => setReportTarget(null)} onDone={handleReported} />
      )}
      <Sheet
        open={!!blockTarget}
        onClose={() => setBlockTarget(null)}
        title={blockShown ? `Bloquear ${blockShown.display_name}?` : 'Bloquear?'}
        maxWidth={420}
        footer={(
          <div className="flex gap-3">
            <button type="button" onClick={() => setBlockTarget(null)} className="btn-secondary flex-1 !py-3"><span>Cancelar</span></button>
            <button type="button" onClick={handleBlock} className="flex-1 min-h-[48px] py-3 rounded-full bg-red-600 text-white font-semibold hover:bg-red-500 transition-colors">Bloquear</button>
          </div>
        )}
      >
        <p className="text-sm text-gray-400 leading-relaxed pb-1">
          Vocês não vão mais se ver no app. A pessoa não é avisada. Dá para desbloquear em Perfil.
        </p>
      </Sheet>
    </>
  );

  if (showFullProfile && currentProfile && !isDesktop) {
    return (
      <>
        <FullProfileView
          profile={currentProfile}
          likesDisabled={likesBlocked}
          onClose={() => setShowFullProfile(false)}
          onPass={() => { setShowFullProfile(false); handlePass(); }}
          onLike={(isSuper) => { haptic.light(); setShowFullProfile(false); handleLike(isSuper); }}
          onCommentLike={setCommentTarget}
          onBlock={() => setBlockTarget(currentProfile)}
          onReport={() => setReportTarget(currentProfile)}
        />
        {overlays}
      </>
    );
  }

  const column = 'flex-1 min-h-0 w-full max-w-sm lg:max-w-[400px] flex flex-col items-center gap-3 px-4 pt-3 pb-3 lg:p-0';
  const showDots = !user?.is_premium;
  const likesLeft = limitReached ? 0 : DAILY_LIKES - likesUsed;

  // Esqueleto no formato do card (primeira carga e "buscando mais")
  const skeleton = (
    <div className="flex-1 min-h-0 w-full flex justify-center gap-8 lg:px-6 lg:pb-6 lg:pt-2">
      <div className={column}>
        <div className="relative w-full flex-1 min-h-0 max-h-[640px]">
          <CardSkeleton className="!min-h-0" />
        </div>
        <div className="flex items-center justify-center gap-5 pt-1 flex-shrink-0" aria-hidden="true">
          <Skeleton className="w-16 h-16 !rounded-full" />
          <Skeleton className="w-12 h-12 !rounded-full" />
          <Skeleton className="w-16 h-16 !rounded-full" />
        </div>
      </div>
      {isDesktop && (
        <div className="flex-1 min-w-0 max-w-[560px] rounded-card bg-surface border border-line/10 p-6 space-y-4" aria-hidden="true">
          <Skeleton className="h-8 w-1/2" />
          <Skeleton className="h-4 w-3/4" />
          <Skeleton className="h-4 w-2/3" />
          <Skeleton className="h-40 w-full !rounded-card mt-6" />
        </div>
      )}
    </div>
  );

  let content;
  let fullWidth = false;
  if (isLoading || (!currentProfile && isFetchingMore && !paused && !loadError)) {
    content = skeleton;
    fullWidth = true;
  } else if (paused) {
    content = (
      <div className="text-center px-2 flex flex-col items-center animate-fade-swap">
        <PauseCircle className="w-12 h-12 text-gray-500 mb-5" strokeWidth={1.5} aria-hidden="true" />
        <h2 className="text-2xl font-semibold text-gray-100 mb-2">Você está em pausa</h2>
        <p className="text-gray-400 mb-8 max-w-sm mx-auto">
          Seu perfil não aparece para ninguém e você não vê novos perfis. Volte quando quiser.
        </p>
        <button onClick={resumeFromPause} className="btn-primary"><span>Voltar a aparecer</span></button>
      </div>
    );
  } else if (loadError && !currentProfile) {
    content = (
      <div className="text-center flex flex-col items-center animate-fade-swap">
        <AlertCircle className="w-12 h-12 text-gray-500 mb-5" strokeWidth={1.5} aria-hidden="true" />
        <h2 className="text-2xl font-semibold text-gray-100 mb-2">Não deu para carregar</h2>
        <p className="text-gray-400 mb-8 max-w-sm mx-auto">Verifique sua conexão e tente de novo.</p>
        <button onClick={() => loadFeed(true)} className="btn-secondary"><span className="flex items-center gap-2"><RefreshCw className="w-5 h-5" /> Tentar de novo</span></button>
      </div>
    );
  } else if (!currentProfile) {
    content = (
      <div className="text-center px-2 flex flex-col items-center">
        <svg viewBox="0 0 100 100" className="w-24 h-24 text-act-400 mb-6" aria-hidden="true">
          <path
            d={HEART}
            fill="none"
            stroke="currentColor"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
            pathLength="1"
            strokeDasharray="1"
            className="animate-draw"
          />
        </svg>
        <h2 className="text-xl font-semibold text-gray-100 mb-2 max-w-xs">Você viu todos os perfis dentro dos seus filtros.</h2>
        <p className="text-gray-400 mb-8 max-w-sm mx-auto">
          Novas pessoas entram todos os dias. Ampliar a distância ou a faixa de idade também ajuda.
        </p>
        <div className="flex flex-col sm:flex-row gap-3 justify-center">
          <button onClick={() => setShowFilters(true)} className="btn-primary">
            <span className="flex items-center gap-2"><SlidersHorizontal className="w-5 h-5" /> Ajustar filtros</span>
          </button>
          <button onClick={() => loadFeed(true)} className="btn-secondary">
            <span className="flex items-center gap-2"><RefreshCw className="w-5 h-5" /> Atualizar</span>
          </button>
        </div>
      </div>
    );
  } else {
    fullWidth = true;
    const banner = (relaxed || limitReached) && (
      <div className="w-full px-4 py-2.5 rounded-field text-xs flex items-start gap-2 flex-shrink-0 animate-fade-swap bg-soft text-gray-200">
        <Info className="w-4 h-4 flex-shrink-0 mt-px text-act-400" />
        {limitReached ? (
          <span>Você usou seus likes de hoje. Ainda dá para ver perfis; os likes voltam à meia-noite.</span>
        ) : (
          <span>
            Ninguém passou em todos os seus filtros agora, então mostramos pessoas fora da distância ou idade escolhidas.{' '}
            <button onClick={() => setShowFilters(true)} className="underline font-semibold">Ajustar filtros</button>
          </span>
        )}
      </div>
    );

    content = (
      <div className="flex-1 min-h-0 w-full flex justify-center gap-8 lg:px-6 lg:pb-6 lg:pt-2">
        <div className={column}>
          {showDots && <LikeDots remaining={likesLeft} total={DAILY_LIKES} className="flex-shrink-0 pt-0.5" />}
          {banner}
          <div className="relative w-full flex-1 min-h-0 max-h-[640px]">
            <SwipeCard
              key={currentProfile.user_id}
              profile={currentProfile}
              nextProfile={profiles[currentIndex + 1]}
              exitDirection={swipeDirection}
              onSwipe={handleSwipe}
              onExited={finishExit}
              onOpen={isDesktop ? null : () => setShowFullProfile(true)}
              onCommentLike={isDesktop ? commentLike : null}
              onPhotoChange={(photo) => { currentPhotoRef.current = photo; }}
              showInfoButton={!isDesktop}
            />
          </div>
          <FeedActions
            onPass={handlePass}
            onLike={(isSuper) => { (isSuper ? haptic.medium : haptic.light)(); handleLike(isSuper); }}
            likesDisabled={limitReached}
            className="flex-shrink-0 pt-1"
          />
          {isDesktop && (
            <button
              type="button"
              onClick={() => setShowShortcuts(true)}
              className="text-xs font-medium text-gray-500 hover:text-gray-300 transition-colors flex-shrink-0"
              title="Atalhos do teclado (?)"
            >
              Atalhos do teclado
            </button>
          )}
        </div>

        {isDesktop && (
          <aside
            key={currentProfile.user_id}
            className="flex-1 min-w-0 max-w-[560px] overflow-y-auto hide-scrollbar rounded-card bg-surface border border-line/10 pb-8 animate-fade-swap"
            aria-label={`Perfil de ${currentProfile.display_name}`}
          >
            <div className="px-6 pt-6">
              <p className="text-sm font-semibold text-gray-400">Perfil completo</p>
              <h2 className="text-[28px] leading-tight font-heading text-gray-100 mt-1">
                <span className="font-semibold">{currentProfile.display_name}</span>
                {currentProfile.age ? <span className="font-normal">, {currentProfile.age}</span> : null}
              </h2>
            </div>
            <ProfileDetails
              profile={currentProfile}
              showHero={false}
              onCommentLike={commentLike}
              onLikePrompt={commentLike}
            />
            <SafetyActions
              onBlock={() => setBlockTarget(currentProfile)}
              onReport={() => setReportTarget(currentProfile)}
              className="px-6 mt-8"
            />
          </aside>
        )}
      </div>
    );
  }

  const filtersButton = (
    <button
      type="button"
      onClick={() => setShowFilters(true)}
      className="w-10 h-10 rounded-full bg-surface-2 border border-line/15 flex items-center justify-center text-gray-200 hover:bg-fg/10 transition-colors"
      aria-label="Filtros"
      title="Filtros"
    >
      <SlidersHorizontal className="w-5 h-5" />
    </button>
  );

  return (
    <AppLayout disableScroll width={fullWidth ? 'wide' : 'narrow'} headerAction={paused ? null : filtersButton}>
      <div className={`flex-1 min-h-0 flex flex-col items-center justify-center relative overflow-hidden w-full ${fullWidth ? '' : 'px-6 py-3'}`}>
        {content}
      </div>
      {overlays}
    </AppLayout>
  );
}
