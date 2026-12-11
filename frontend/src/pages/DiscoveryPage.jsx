import { useState, useEffect, useCallback, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Heart, X, MapPin, Sparkles, Loader2, RefreshCw, User, Info, MessageCircle,
  SlidersHorizontal, BadgeCheck, PauseCircle, AlertCircle,
} from 'lucide-react';
import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics';
import { Capacitor } from '@capacitor/core';
import { discoveryAPI, matchingAPI, safetyAPI, apiErrorMessage } from '../services/api';
import { createReconnectingSocket } from '../services/realtime';
import { getUnseenEndedMatch, markEndedMatchSeen } from '../services/endedMatch';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import AppLayout from '../components/AppLayout';
import FiltersSheet from '../components/discovery/FiltersSheet';
import FullProfileView, { primaryPhoto, locationLabel } from '../components/discovery/FullProfileView';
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

  useEffect(() => {
    const socket = createReconnectingSocket('/ws/notifications/', {
      onMessage: (data) => notificationHandlerRef.current?.(data),
    });
    return () => socket.close();
  }, []);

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
      <Portal><div className="fixed inset-0 z-50 bg-[#0a0a0f]/95 flex items-center justify-center p-6">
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

  if (showFullProfile && currentProfile) {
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
        <div className="w-20 h-20 rounded-full bg-[#1a1a2e] flex items-center justify-center mx-auto mb-6">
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
        <div className="w-20 h-20 rounded-full bg-[#1a1a2e] flex items-center justify-center mx-auto mb-6">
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
        <div className="w-20 h-20 rounded-full bg-[#1a1a2e] flex items-center justify-center mx-auto mb-6">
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
    const photo = primaryPhoto(currentProfile);
    const location = locationLabel(currentProfile);
    content = (
      <div className="w-full max-w-sm flex flex-col relative flex-shrink-0" style={{ height: 'calc(100% - 12px)', maxHeight: '650px' }}>
        <div
          key={currentProfile.user_id}
          className={`force-dark relative w-full h-full rounded-3xl overflow-hidden bg-[#0a0a0f] shadow-[0_0_40px_rgba(139,92,246,0.1)] border border-white/5 ${
            swipeDirection === 'right'
              ? 'animate-[card-swipe-right_0.4s_ease-out_forwards]'
              : swipeDirection === 'left'
                ? 'animate-[card-swipe-left_0.4s_ease-out_forwards]'
                : 'animate-fade-in-up'
          }`}
        >
          {photo ? (
            <img src={photo} alt={currentProfile.display_name} className="absolute inset-0 w-full h-full object-cover" />
          ) : (
            <div className="absolute inset-0 bg-[#15141c] flex items-center justify-center"><User className="w-32 h-32 text-gray-600/30" /></div>
          )}

          <div className="absolute inset-x-0 bottom-0 h-2/3 bg-gradient-to-t from-black via-black/60 to-transparent pointer-events-none" />

          <button
            type="button"
            onClick={() => setShowFullProfile(true)}
            className="absolute inset-x-0 top-0 bottom-28 w-full text-left"
            aria-label={`Ver perfil completo de ${currentProfile.display_name}`}
          />

          <div className="absolute bottom-24 left-0 right-0 p-6 pointer-events-none">
            <div className="flex justify-between items-end gap-3">
              <div className="min-w-0">
                <h2 className="text-3xl font-bold text-white mb-2 drop-shadow-md font-heading flex items-center gap-2">
                  <span className="truncate">{currentProfile.display_name}{currentProfile.age ? `, ${currentProfile.age}` : ''}</span>
                  {currentProfile.is_verified && <BadgeCheck className="w-6 h-6 text-sky-400 flex-shrink-0" aria-label="Perfil verificado" />}
                </h2>
                <div className="flex flex-col gap-1.5">
                  {location && (
                    <div className="flex items-center gap-1.5 text-white/90 text-sm font-medium drop-shadow-md">
                      <MapPin className="w-4 h-4 text-purple-400" />
                      <span>{location}</span>
                    </div>
                  )}
                  {currentProfile.job_title && (
                    <div className="text-white/80 text-sm drop-shadow-md truncate">💼 {currentProfile.job_title}</div>
                  )}
                </div>
              </div>
              <button
                onClick={() => setShowFullProfile(true)}
                className="w-10 h-10 flex-shrink-0 rounded-full bg-white/20 backdrop-blur-md flex items-center justify-center text-white hover:bg-white/30 transition-colors pointer-events-auto shadow-lg border border-white/20"
                aria-label="Ver perfil completo"
              >
                <Info className="w-5 h-5" />
              </button>
            </div>
            {currentProfile.bio && (
              <p className="text-gray-300 text-sm leading-relaxed mt-4 line-clamp-2 drop-shadow-md font-medium max-w-[90%]">{currentProfile.bio}</p>
            )}
          </div>

          {swipeDirection === 'right' && (
            <div className="absolute top-8 left-6 px-6 py-2 rounded-2xl border-4 border-green-400/80 bg-green-500/20 backdrop-blur-sm text-green-400 font-black text-3xl rotate-[-15deg] animate-fade-in tracking-wider">
              CURTI
            </div>
          )}
          {swipeDirection === 'left' && (
            <div className="absolute top-8 right-6 px-6 py-2 rounded-2xl border-4 border-red-400/80 bg-red-500/20 backdrop-blur-sm text-red-400 font-black text-3xl rotate-[15deg] animate-fade-in tracking-wider">
              PASSO
            </div>
          )}

          <div className="absolute bottom-6 left-0 right-0 flex items-center justify-center gap-6">
            <button id="discovery-pass" onClick={handlePass} aria-label="Passar"
              className="w-16 h-16 rounded-full border border-red-500/30 flex items-center justify-center text-red-400 hover:bg-red-500/20 hover:border-red-500/60 transition-all hover:scale-110 active:scale-95 bg-[#0a0a0f]/80 backdrop-blur-md">
              <X className="w-7 h-7" />
            </button>
            <button id="discovery-super-like" onClick={() => handleLike(true)} disabled={limitReached} aria-label="Super like"
              className="w-12 h-12 rounded-full border border-purple-500/30 flex items-center justify-center text-purple-400 hover:bg-purple-500/20 hover:border-purple-500/60 transition-all hover:scale-110 active:scale-95 bg-[#0a0a0f]/80 backdrop-blur-md disabled:opacity-40">
              <Sparkles className="w-5 h-5" />
            </button>
            <button id="discovery-like" onClick={() => handleLike(false)} disabled={limitReached} aria-label="Curtir"
              className="w-16 h-16 rounded-full gradient-bg flex items-center justify-center text-white hover:scale-110 active:scale-95 transition-all glow-purple disabled:opacity-40">
              <Heart className="w-7 h-7 fill-white" />
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <AppLayout disableScroll>
      <div className="flex-1 flex flex-col items-center justify-center px-6 relative overflow-hidden w-full py-3">
        <div className="fixed z-[60]" style={{ top: 'calc(var(--sat) + 16px)', right: '16px' }}>
          <button
            onClick={() => setShowFilters(true)}
            className="w-10 h-10 rounded-full bg-[#1a1a2e]/80 backdrop-blur-md border border-[rgba(139,92,246,0.3)] flex items-center justify-center text-purple-400 hover:bg-[rgba(139,92,246,0.2)] transition-colors shadow-lg"
            aria-label="Filtros"
          >
            <SlidersHorizontal className="w-5 h-5" />
          </button>
        </div>

        {(relaxed || limitReached) && currentProfile && !paused && (
          <div className="w-full max-w-sm mb-2 px-4 py-2 rounded-xl text-xs border flex items-start gap-2 flex-shrink-0 animate-fade-in
            bg-purple-500/10 border-[rgba(139,92,246,0.3)] text-purple-200">
            <Info className="w-4 h-4 flex-shrink-0 mt-px" />
            {limitReached ? (
              <span>Você usou seus likes de hoje. Ainda dá para ver perfis; os likes voltam à meia-noite.</span>
            ) : (
              <span>
                Ninguém passou em todos os seus filtros agora, então mostramos pessoas fora da distância ou idade escolhidas.{' '}
                <button onClick={() => setShowFilters(true)} className="underline font-semibold">Ajustar filtros</button>
              </span>
            )}
          </div>
        )}

        {content}
      </div>
      {overlays}
    </AppLayout>
  );
}
