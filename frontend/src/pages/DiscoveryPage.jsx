import { useState, useEffect, useCallback, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Heart, Sparkles, Loader2, RefreshCw, Info, MessageCircle,
  SlidersHorizontal, PauseCircle, AlertCircle,
} from 'lucide-react';
import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics';
import { Capacitor } from '@capacitor/core';
import { discoveryAPI, matchingAPI, safetyAPI, apiErrorMessage } from '../services/api';
import { onNotification } from '../services/notifications';
import { getUnseenEndedMatch, markEndedMatchSeen } from '../services/endedMatch';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import AppLayout from '../components/AppLayout';
import FiltersSheet from '../components/discovery/FiltersSheet';
import FullProfileView, { SafetyActions } from '../components/discovery/FullProfileView';
import FeedActions from '../components/discovery/FeedActions';
import SwipeCard from '../components/discovery/SwipeCard';
import ProfileDetails, { primaryPhoto } from '../components/profile/ProfileDetails';
import { useMediaQuery } from '../hooks/useMediaQuery';
import LikeCommentSheet from '../components/discovery/LikeCommentSheet';
import MatchEndedScreen from '../components/chat/MatchEndedScreen';
import ReportModal from '../components/safety/ReportModal';
import Portal from '../components/Portal';

// Cache em memória: mantém a pilha de cards ao trocar de aba
let cachedProfiles = [];
let cachedCurrentIndex = 0;
let cachedRelaxed = false;
let cacheTimestamp = 0;
const CACHE_TTL = 10 * 60 * 1000;
let cacheEpoch = 0; // muda a cada logout: respostas antigas são descartadas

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
  imageCache.clear();
}

const haptic = (fn) => {
  if (Capacitor.isNativePlatform()) fn().catch(() => {});
};

export default function DiscoveryPage() {
  const { profile, loadProfile, updateProfile } = useAuth();
  const navigate = useNavigate();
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
  const [showMatch, setShowMatch] = useState(null);
  const [showFullProfile, setShowFullProfile] = useState(false);
  const [showFilters, setShowFilters] = useState(false);
  const [commentTarget, setCommentTarget] = useState(null);
  const [reportTarget, setReportTarget] = useState(null);
  const [blockTarget, setBlockTarget] = useState(null);
  const [ended, setEnded] = useState(null);

  const isDesktop = useMediaQuery('(min-width: 1024px)');
  const animatingRef = useRef(false);
  const profilesRef = useRef(profiles);
  profilesRef.current = profiles;

  const currentProfile = profiles[currentIndex];

  const setIndex = useCallback((updater) => {
    setCurrentIndex((prev) => {
      const next = typeof updater === 'function' ? updater(prev) : updater;
      cachedCurrentIndex = next;
      return next;
    });
  }, []);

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
    try {
      const { data } = await discoveryAPI.getFeed();
      if (epoch !== cacheEpoch) return;
      applyFeed(data, { append: false });
      cacheTimestamp = Date.now();
    } catch {
      if (epoch === cacheEpoch) setLoadError(true);
    } finally {
      if (epoch === cacheEpoch) setIsLoading(false);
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

  // Carga inicial + aviso de match encerrado pela outra pessoa
  const hasActiveMatch = !!profile?.has_active_match;
  useEffect(() => {
    if (hasActiveMatch) return;
    loadFeed();
    let alive = true;
    getUnseenEndedMatch().then((info) => alive && info && setEnded(info));
    return () => { alive = false; };
  }, [hasActiveMatch, loadFeed]);

  // ------------------------------------------------------------------ notificações em tempo real

  const showMatchFromServer = useCallback(async () => {
    try {
      const resp = await matchingAPI.getCurrentMatch();
      const m = resp.status === 200 ? resp.data : null;
      if (m?.id) {
        const myId = profile?.user_id;
        setMatchLocked(true);
        setShowMatch(m.user_1_id === myId ? m.profile_user_2 : m.profile_user_1);
        haptic(() => Haptics.notification({ type: NotificationType.Success }));
      }
    } finally {
      await loadProfile();
    }
  }, [loadProfile, profile?.user_id]);

  const notificationHandlerRef = useRef(null);
  notificationHandlerRef.current = async (data) => {
    if (data.type === 'match_created' && !showMatch) {
      await showMatchFromServer();
    } else if (data.type === 'match_ended') {
      await loadProfile();
      if (data.ended_by !== profile?.user_id) {
        const info = await getUnseenEndedMatch();
        if (info) setEnded(info);
      }
    }
  };

  // Canal de avisos único do app (aberto no login)
  useEffect(() => onNotification((data) => notificationHandlerRef.current?.(data)), []);

  // ------------------------------------------------------------------ ações

  const advance = (direction) => {
    setSwipeDirection(direction);
    setTimeout(() => {
      setSwipeDirection(null);
      setIndex((prev) => prev + 1);
      animatingRef.current = false;
    }, 300);
  };

  /**
   * Like otimista: o card avança na hora e o servidor confirma em segundo plano.
   * O servidor é quem garante o Match Único (trava no banco); aqui só travamos
   * os botões quando o match chega.
   */
  const handleLike = async (isSuperLike = false, comment = null, target = currentProfile) => {
    if (!target || matchLocked || limitReached || animatingRef.current) return;
    animatingRef.current = true;
    const likedProfile = target;
    haptic(() => Haptics.impact({ style: ImpactStyle.Light }));
    advance('right');

    try {
      const { data } = await matchingAPI.giveLike(likedProfile.user_id, isSuperLike, comment);
      if (data.is_match) {
        setMatchLocked(true);
        haptic(() => Haptics.notification({ type: NotificationType.Success }));
        setShowMatch(likedProfile);
        loadProfile();
      }
    } catch (err) {
      const code = err.response?.data?.code;
      if (code === 'has_active_match') {
        setMatchLocked(true);
        await loadProfile();
        navigate('/chat');
      } else if (code === 'daily_limit') {
        // O like não valeu: devolve o card para a pessoa não perder o perfil
        setLimitReached(true);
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
    matchingAPI.givePass(currentProfile.user_id).catch(() => {});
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

  // Setas do teclado no computador: ← passa, → curte
  const keyHandlerRef = useRef(null);
  keyHandlerRef.current = (e) => {
    if (showFullProfile || showFilters || commentTarget || reportTarget || blockTarget || showMatch) return;
    if (e.target.closest?.('input, textarea, select, [contenteditable="true"]')) return;
    if (e.key === 'ArrowLeft') handleSwipe('left');
    else if (e.key === 'ArrowRight') handleSwipe('right');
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
          setEnded(null);
        }}
      />
    );
  }

  if (showMatch) {
    const photo = primaryPhoto(showMatch);
    return (
      <Portal><div className="fixed inset-0 z-50 bg-canvas/95 flex items-center justify-center p-6">
        <div className="text-center animate-match-celebration">
          <div className="relative mb-8">
            <div className="w-32 h-32 rounded-full gradient-bg p-1 mx-auto animate-pulse-glow">
              {photo ? (
                <img src={photo} alt={showMatch.display_name} className="w-full h-full rounded-full object-cover" />
              ) : (
                <div className="w-full h-full rounded-full flex items-center justify-center">
                  <Heart className="w-16 h-16 text-white fill-white animate-heartbeat" />
                </div>
              )}
            </div>
            <div className="absolute -top-4 left-1/4 text-4xl animate-float" style={{ animationDelay: '0.2s' }}>💜</div>
            <div className="absolute -top-2 right-1/4 text-3xl animate-float" style={{ animationDelay: '0.5s' }}>❤️</div>
          </div>
          <h1 className="text-5xl font-extrabold font-heading gradient-text mb-3">Deu match!</h1>
          <p className="text-gray-400 text-lg mb-2">
            Você e <strong className="text-gray-100">{showMatch.display_name}</strong> se curtiram.
          </p>
          <p className="text-gray-500 text-sm mb-10 max-w-xs mx-auto">
            Este é o seu único match. Vocês têm 48 horas para a primeira mensagem.
          </p>
          <button onClick={async () => { await loadProfile(); navigate('/chat'); }} className="back-button-intercept btn-primary text-lg !px-10 !py-4">
            <span className="flex items-center gap-2">Ir para a conversa <MessageCircle className="w-5 h-5" /></span>
          </button>
        </div>
      </div></Portal>
    );
  }

  if (hasActiveMatch) {
    return (
      <AppLayout disableScroll>
        <div className="flex-1 flex flex-col items-center justify-center px-6 text-center">
          <div className="w-20 h-20 rounded-full bg-pink-500/10 flex items-center justify-center mb-6">
            <Heart className="w-10 h-10 text-pink-500 fill-pink-500" />
          </div>
          <h2 className="text-2xl font-bold font-heading mb-3">Você está em um match</h2>
          <p className="text-gray-400 mb-8 max-w-sm mx-auto">
            No OneMatch é uma pessoa por vez. Para ver novos perfis, encerre o match atual pelo menu da conversa.
          </p>
          <button onClick={() => navigate('/chat')} className="btn-primary group">
            <span className="flex items-center gap-2">
              Ir para a conversa <MessageCircle className="w-5 h-5 group-hover:scale-110 transition-transform" />
            </span>
          </button>
        </div>
      </AppLayout>
    );
  }

  // ------------------------------------------------------------------ feed

  const overlays = (
    <>
      {showFilters && <FiltersSheet profile={profile} onClose={() => setShowFilters(false)} onSave={handleSaveFilters} />}
      {commentTarget && currentProfile && (
        <LikeCommentSheet
          target={commentTarget}
          name={currentProfile.display_name}
          onCancel={() => setCommentTarget(null)}
          onSend={(comment) => {
            setCommentTarget(null);
            setShowFullProfile(false);
            handleLike(false, comment);
          }}
        />
      )}
      {reportTarget && (
        <ReportModal userId={reportTarget.user_id} name={reportTarget.display_name} onClose={() => setReportTarget(null)} onDone={handleReported} />
      )}
      {blockTarget && (
        <Portal><div className="fixed inset-0 z-[130] bg-black/70 flex items-center justify-center p-6 animate-fade-in">
          <div className="glass-strong rounded-2xl p-6 max-w-sm w-full animate-fade-in-up">
            <h3 className="text-lg font-bold mb-2">Bloquear {blockTarget.display_name}?</h3>
            <p className="text-sm text-gray-400 mb-6">Vocês não vão mais se ver no app. A pessoa não é avisada. Dá para desbloquear em Perfil.</p>
            <div className="flex gap-3">
              <button onClick={() => setBlockTarget(null)} className="back-button-intercept btn-secondary flex-1 !py-3"><span>Cancelar</span></button>
              <button onClick={handleBlock} className="flex-1 py-3 rounded-full bg-red-600 text-white font-semibold hover:bg-red-500">Bloquear</button>
            </div>
          </div>
        </div></Portal>
      )}
    </>
  );

  if (showFullProfile && currentProfile && !isDesktop) {
    return (
      <>
        <FullProfileView
          profile={currentProfile}
          likesDisabled={limitReached || matchLocked}
          onClose={() => setShowFullProfile(false)}
          onPass={() => { setShowFullProfile(false); handlePass(); }}
          onLike={(isSuper) => { setShowFullProfile(false); handleLike(isSuper); }}
          onCommentLike={setCommentTarget}
          onBlock={() => setBlockTarget(currentProfile)}
          onReport={() => setReportTarget(currentProfile)}
        />
        {overlays}
      </>
    );
  }

  let content;
  if (isLoading) {
    content = (
      <div className="flex flex-col items-center gap-4 animate-fade-in">
        <Loader2 className="w-10 h-10 text-purple-400 animate-spin" />
        <p className="text-gray-400">Carregando perfis...</p>
      </div>
    );
  } else if (paused) {
    content = (
      <div className="text-center animate-fade-in-up px-2">
        <div className="w-20 h-20 rounded-full bg-surface-2 flex items-center justify-center mx-auto mb-6">
          <PauseCircle className="w-10 h-10 text-purple-400" />
        </div>
        <h2 className="text-2xl font-bold font-heading mb-3">Você está em pausa</h2>
        <p className="text-gray-400 mb-8 max-w-sm mx-auto">
          Seu perfil não aparece para ninguém e você não vê novos perfis. Volte quando quiser.
        </p>
        <button onClick={resumeFromPause} className="btn-primary"><span>Voltar a aparecer</span></button>
      </div>
    );
  } else if (loadError && !currentProfile) {
    content = (
      <div className="text-center animate-fade-in-up">
        <div className="w-20 h-20 rounded-full bg-surface-2 flex items-center justify-center mx-auto mb-6">
          <AlertCircle className="w-10 h-10 text-amber-400" />
        </div>
        <h2 className="text-2xl font-bold font-heading mb-3">Não deu para carregar</h2>
        <p className="text-gray-400 mb-8 max-w-sm mx-auto">Verifique sua conexão e tente de novo.</p>
        <button onClick={() => loadFeed(true)} className="btn-secondary"><span className="flex items-center gap-2"><RefreshCw className="w-5 h-5" /> Tentar de novo</span></button>
      </div>
    );
  } else if (!currentProfile && isFetchingMore) {
    content = (
      <div className="flex flex-col items-center gap-4 animate-fade-in">
        <Loader2 className="w-10 h-10 text-purple-400 animate-spin" />
        <p className="text-gray-400">Buscando mais pessoas...</p>
      </div>
    );
  } else if (!currentProfile) {
    content = (
      <div className="text-center animate-fade-in-up px-2">
        <div className="w-20 h-20 rounded-full bg-surface-2 flex items-center justify-center mx-auto mb-6">
          <Sparkles className="w-10 h-10 text-purple-400" />
        </div>
        <h2 className="text-2xl font-bold font-heading mb-3">Por enquanto é só</h2>
        <p className="text-gray-400 mb-8 max-w-sm mx-auto">
          Você viu todo mundo disponível agora. Novas pessoas entram todos os dias. Ampliar a distância ou a faixa de idade também ajuda.
        </p>
        <div className="flex flex-col sm:flex-row gap-3 justify-center">
          <button onClick={() => loadFeed(true)} className="btn-secondary group">
            <span className="flex items-center gap-2"><RefreshCw className="w-5 h-5 transition-transform group-hover:rotate-180 duration-500" /> Atualizar</span>
          </button>
          <button onClick={() => setShowFilters(true)} className="btn-primary">
            <span className="flex items-center gap-2"><SlidersHorizontal className="w-5 h-5" /> Ajustar filtros</span>
          </button>
        </div>
      </div>
    );
  } else {
    const banner = (relaxed || limitReached) && (
      <div className="w-full px-4 py-2 rounded-xl text-xs border flex items-start gap-2 flex-shrink-0 animate-fade-in bg-purple-500/10 border-line/30 text-gray-200">
        <Info className="w-4 h-4 flex-shrink-0 mt-px text-purple-400" />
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
    const commentLike = limitReached || matchLocked ? null : setCommentTarget;

    content = (
      <div className="flex-1 min-h-0 w-full flex justify-center gap-8 lg:px-6 lg:pb-6 lg:pt-2">
        <div className="flex-1 min-h-0 w-full max-w-sm lg:max-w-[400px] flex flex-col items-center gap-3 px-4 pt-3 pb-3 lg:p-0">
          {banner}
          <div className="relative w-full flex-1 min-h-0 max-h-[640px]">
            <SwipeCard
              profile={currentProfile}
              nextProfile={profiles[currentIndex + 1]}
              exitDirection={swipeDirection}
              onSwipe={handleSwipe}
              onOpen={isDesktop ? null : () => setShowFullProfile(true)}
              onCommentLike={isDesktop ? commentLike : null}
              showInfoButton={!isDesktop}
            />
          </div>
          <FeedActions
            onPass={handlePass}
            onLike={(isSuper) => handleLike(isSuper)}
            likesDisabled={limitReached}
            className="flex-shrink-0 pt-1"
          />
        </div>

        {isDesktop && (
          <aside
            key={currentProfile.user_id}
            className="flex-1 min-w-0 max-w-[560px] overflow-y-auto hide-scrollbar rounded-3xl bg-surface border border-line/10 pb-8 animate-fade-in"
            aria-label={`Perfil de ${currentProfile.display_name}`}
          >
            <div className="px-6 pt-6">
              <p className="text-xs font-semibold text-gray-500 uppercase tracking-wider">Perfil completo</p>
              <h2 className="text-2xl font-bold font-heading text-gray-100 mt-1">
                {currentProfile.display_name}{currentProfile.age ? `, ${currentProfile.age}` : ''}
              </h2>
            </div>
            <ProfileDetails profile={currentProfile} showHero={false} onCommentLike={commentLike} />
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
      className="w-10 h-10 rounded-full bg-surface-2 border border-line/30 flex items-center justify-center text-purple-400 hover:bg-purple-500/15 transition-colors"
      aria-label="Filtros"
      title="Filtros"
    >
      <SlidersHorizontal className="w-5 h-5" />
    </button>
  );

  const isFeed = !isLoading && !paused && !!currentProfile;
  return (
    <AppLayout disableScroll width={isFeed ? 'wide' : 'narrow'} headerAction={paused ? null : filtersButton}>
      <div className={`flex-1 min-h-0 flex flex-col items-center justify-center relative overflow-hidden w-full ${isFeed ? '' : 'px-6 py-3'}`}>
        {content}
      </div>
      {overlays}
    </AppLayout>
  );
}
