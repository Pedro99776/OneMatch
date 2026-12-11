import { useState, useEffect, useLayoutEffect, useRef, useCallback, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Send, ArrowLeft, Loader2, User, MoreVertical, BadgeCheck, Clock, Sparkles,
  UserX, Flag, HeartCrack, Eye, WifiOff,
} from 'lucide-react';
import { matchingAPI, chatAPI, safetyAPI, apiErrorMessage } from '../services/api';
import { createReconnectingSocket, fetchWsTicket } from '../services/realtime';
import { chatCache, mergeMessages, setChatUnread } from '../services/chatCache';
import { onNotification } from '../services/notifications';
import { getUnseenEndedMatch, markEndedMatchSeen } from '../services/endedMatch';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import ProfilePreviewModal from '../components/profile/ProfilePreviewModal';
import NavSidebar from '../components/NavSidebar';
import MessageBubble from '../components/chat/MessageBubble';
import UnmatchModal from '../components/chat/UnmatchModal';
import MatchEndedScreen from '../components/chat/MatchEndedScreen';
import ReportModal from '../components/safety/ReportModal';
import Portal from '../components/Portal';

const PAGE_SIZE = 50; // igual ao servidor
const MAX_LENGTH = 2000;
const PING_INTERVAL_MS = 45000; // mantém a presença viva (TTL de 120 s no servidor)
const SEND_TIMEOUT_MS = 12000; // sem confirmação nesse tempo -> "não enviada"

// ---------------------------------------------------------------------------
// Utilidades
// ---------------------------------------------------------------------------

function isSameDay(a, b) {
  const da = new Date(a);
  const db = new Date(b);
  return da.getFullYear() === db.getFullYear() && da.getMonth() === db.getMonth() && da.getDate() === db.getDate();
}

function formatDateSeparator(isoString) {
  const d = new Date(isoString);
  const today = new Date();
  const yesterday = new Date(today);
  yesterday.setDate(today.getDate() - 1);
  if (isSameDay(d, today)) return 'Hoje';
  if (isSameDay(d, yesterday)) return 'Ontem';
  return d.toLocaleDateString('pt-BR', { day: '2-digit', month: 'long', year: 'numeric' });
}

const ACTIVITY_LABEL = {
  online: 'Online agora',
  recent: 'Esteve online hoje',
  away: 'Offline',
};

function formatRemaining(ms) {
  if (ms <= 0) return 'menos de 1 minuto';
  const hours = Math.floor(ms / 3600000);
  const minutes = Math.floor((ms % 3600000) / 60000);
  if (hours >= 1) return `${hours}h${minutes ? ` ${minutes}min` : ''}`;
  return `${Math.max(1, minutes)} min`;
}

const newClientId = () => `c-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

// ---------------------------------------------------------------------------
// Página
// ---------------------------------------------------------------------------

export default function ChatPage() {
  const { profile, loadProfile } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const myId = profile?.user_id;

  const [match, setMatch] = useState(chatCache.match);
  const [messages, setMessages] = useState(chatCache.messages);
  const [isLoading, setIsLoading] = useState(!chatCache.match);
  const [hasMore, setHasMore] = useState(chatCache.messages.length >= PAGE_SIZE);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [newMessage, setNewMessage] = useState('');
  const [isOtherTyping, setIsOtherTyping] = useState(false);
  const [connected, setConnected] = useState(true);
  const [now, setNow] = useState(Date.now());

  const [menuOpen, setMenuOpen] = useState(false);
  const [showProfile, setShowProfile] = useState(false);
  const [showUnmatch, setShowUnmatch] = useState(false);
  const [isUnmatching, setIsUnmatching] = useState(false);
  const [showReport, setShowReport] = useState(false);
  const [confirmBlock, setConfirmBlock] = useState(false);
  const [ended, setEnded] = useState(null); // dados do match encerrado pela outra pessoa

  const socketRef = useRef(null);
  const listRef = useRef(null);
  const inputRef = useRef(null);
  const stickToBottomRef = useRef(true);
  const scrollRestoreRef = useRef(null);
  const typingTimerRef = useRef(null);
  const sentTypingRef = useRef(0);
  const markReadTimerRef = useRef(null);
  const sendTimersRef = useRef({});
  const endingByMeRef = useRef(false);
  const messagesRef = useRef(messages);
  messagesRef.current = messages;

  const updateMessages = useCallback((updater) => {
    setMessages((prev) => {
      const next = typeof updater === 'function' ? updater(prev) : updater;
      chatCache.messages = next;
      return next;
    });
  }, []);

  // ------------------------------------------------------------------ scroll

  useLayoutEffect(() => {
    const el = listRef.current;
    if (!el) return;
    if (scrollRestoreRef.current !== null) {
      // Carregou mensagens antigas: mantém a posição de leitura
      el.scrollTop = el.scrollHeight - scrollRestoreRef.current;
      scrollRestoreRef.current = null;
    } else if (stickToBottomRef.current) {
      el.scrollTop = el.scrollHeight;
    }
  }, [messages, isOtherTyping]);

  // ------------------------------------------------------------------ leitura

  const emitMarkRead = useCallback(() => {
    if (markReadTimerRef.current || document.visibilityState !== 'visible') return;
    if (socketRef.current?.send({ type: 'read_receipt' })) {
      markReadTimerRef.current = setTimeout(() => { markReadTimerRef.current = null; }, 2000);
    }
  }, []);

  // ------------------------------------------------------------------ fim do match

  const handleMatchEnded = useCallback(async (event) => {
    socketRef.current?.close();
    await loadProfile();
    if (endingByMeRef.current || event?.ended_by === myId) {
      if (event?.match_id) await markEndedMatchSeen(event.match_id);
      return;
    }
    const info = await getUnseenEndedMatch();
    setEnded(info || { status: event?.status, partner: null });
  }, [loadProfile, myId]);

  // ------------------------------------------------------------------ envio

  const markFailed = useCallback((clientId) => {
    clearTimeout(sendTimersRef.current[clientId]);
    delete sendTimersRef.current[clientId];
    updateMessages((prev) => prev.map((m) => (m.client_id === clientId && m.status === 'pending' ? { ...m, status: 'failed' } : m)));
  }, [updateMessages]);

  const transmit = useCallback((msg) => {
    clearTimeout(sendTimersRef.current[msg.client_id]);
    sendTimersRef.current[msg.client_id] = setTimeout(() => markFailed(msg.client_id), SEND_TIMEOUT_MS);
    // Se o socket estiver fechado, fica pendente e sai na reconexão
    socketRef.current?.send({ type: 'chat_message', message: msg.content, client_id: msg.client_id });
  }, [markFailed]);

  const resendPending = useCallback(() => {
    messagesRef.current.filter((m) => m.status === 'pending').forEach(transmit);
  }, [transmit]);

  // ------------------------------------------------------------------ eventos do socket

  const handleSocketMessage = useCallback((data) => {
    switch (data.type) {
      case 'chat_message': {
        const incoming = {
          id: data.msg_id,
          content: data.message,
          sender_id: data.sender_id,
          sender_name: data.sender_name,
          created_at: data.created_at || new Date().toISOString(),
          kind: data.kind || 'text',
          is_read: false,
          reactions: {},
        };
        if (data.client_id) {
          clearTimeout(sendTimersRef.current[data.client_id]);
          delete sendTimersRef.current[data.client_id];
        }
        updateMessages((prev) => {
          if (prev.some((m) => m.id === incoming.id)) return prev;
          const idx = data.client_id ? prev.findIndex((m) => m.client_id === data.client_id) : -1;
          if (idx !== -1) {
            const next = prev.filter((_, i) => i !== idx);
            return mergeMessages(next, [incoming]);
          }
          return mergeMessages(prev, [incoming]);
        });
        if (data.sender_id !== myId) {
          setIsOtherTyping(false);
          if (stickToBottomRef.current) emitMarkRead();
        }
        setMatch((m) => (m && !m.has_conversation_started && incoming.kind === 'text'
          ? { ...m, has_conversation_started: true, first_message_deadline: null } : m));
        break;
      }
      case 'typing':
        clearTimeout(typingTimerRef.current);
        setIsOtherTyping(!!data.is_typing);
        if (data.is_typing) typingTimerRef.current = setTimeout(() => setIsOtherTyping(false), 5000);
        break;
      case 'read_receipt':
        updateMessages((prev) => prev.map((m) => (m.sender_id === myId && !m.is_read ? { ...m, is_read: true } : m)));
        break;
      case 'reaction':
        updateMessages((prev) => prev.map((m) => {
          if (m.id !== data.message_id) return m;
          const reactions = { ...(m.reactions || {}) };
          if (data.emoji) reactions[String(data.user_id)] = data.emoji;
          else delete reactions[String(data.user_id)];
          return { ...m, reactions };
        }));
        break;
      case 'error':
        if (data.code === 'match_inactive') {
          handleMatchEnded({ status: 'unmatched' });
          return;
        }
        if (data.client_id) markFailed(data.client_id);
        if (data.detail) toast.error(data.detail);
        break;
      case 'match_ended':
        handleMatchEnded(data);
        break;
      default:
        break;
    }
  }, [emitMarkRead, handleMatchEnded, markFailed, myId, toast, updateMessages]);

  // Mantém o handler mais novo sem recriar o socket
  const socketHandlerRef = useRef(handleSocketMessage);
  socketHandlerRef.current = handleSocketMessage;

  // ------------------------------------------------------------------ carga inicial + socket

  useEffect(() => {
    let alive = true;
    let pingTimer = null;
    const epoch = chatCache.epoch;

    const applyLatest = (data) => {
      updateMessages((prev) => mergeMessages(prev, data));
      if (messagesRef.current.length <= data.length) setHasMore(data.length >= PAGE_SIZE);
    };

    const refetchLatest = async (matchId) => {
      try {
        const { data } = await chatAPI.getMessages(matchId);
        if (!alive || epoch !== chatCache.epoch) return;
        applyLatest(data);
      } catch {
        // mantém o que já está na tela
      }
    };

    const start = async () => {
      // O ticket do tempo real é pedido junto com os dados do chat, não depois
      const ticketPromise = fetchWsTicket();
      ticketPromise.catch(() => {}); // sem ticket, o socket pede outro ao conectar

      let current;
      let latest = null;
      try {
        // Match + últimas mensagens num pedido só
        const resp = await chatAPI.getCurrent();
        if (!alive || epoch !== chatCache.epoch) return;
        current = resp.status === 200 ? resp.data.match : null;
        latest = resp.status === 200 ? resp.data.messages : null;
      } catch {
        // Sem rede: usa o cache, se houver
        current = chatCache.match;
      }

      if (!current?.id) {
        chatCache.match = null;
        await loadProfile();
        const info = await getUnseenEndedMatch();
        if (!alive) return;
        if (info) setEnded(info);
        else navigate('/discover', { replace: true });
        setIsLoading(false);
        return;
      }

      if (chatCache.match?.id !== current.id) {
        chatCache.messages = [];
        setMessages([]);
      }
      chatCache.match = current;
      setMatch(current);
      if (latest) applyLatest(latest);
      else await refetchLatest(current.id);
      if (!alive) return;
      setIsLoading(false);

      socketRef.current = createReconnectingSocket(`/ws/chat/${current.id}/`, {
        onOpen: (_ws, isReconnect) => {
          setConnected(true);
          if (isReconnect) refetchLatest(current.id); // mensagens que chegaram com o socket fora
          resendPending();
          emitMarkRead();
          clearInterval(pingTimer);
          pingTimer = setInterval(() => socketRef.current?.send({ type: 'ping' }), PING_INTERVAL_MS);
        },
        onMessage: (data) => socketHandlerRef.current(data),
        onClose: () => {
          clearInterval(pingTimer);
          setConnected(false);
        },
      }, { closeWhenHidden: true, ticket: ticketPromise });
    };
    start();

    return () => {
      alive = false;
      clearInterval(pingTimer);
      socketRef.current?.close();
      socketRef.current = null;
      clearTimeout(typingTimerRef.current);
      Object.values(sendTimersRef.current).forEach(clearTimeout);
      sendTimersRef.current = {};
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Relógio para o prazo da primeira mensagem
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(t);
  }, []);

  // Com o app em segundo plano o socket do chat fecha, e a mensagem chega pelo
  // canal de avisos: entra na conversa aberta na mesma hora.
  useEffect(() => {
    setChatUnread(false);
    return onNotification((data) => {
      if (data.type === 'new_message' && data.message && data.match_id === chatCache.match?.id) {
        updateMessages((prev) => mergeMessages(prev, [data.message]));
      }
    });
  }, [updateMessages]);

  // Marca como lida ao voltar para o app
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState !== 'visible') return;
      setChatUnread(false);
      emitMarkRead();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [emitMarkRead]);

  // ------------------------------------------------------------------ ações

  const loadOlder = useCallback(async () => {
    if (!match || loadingOlder || !hasMore) return;
    const firstConfirmed = messagesRef.current.find((m) => typeof m.id === 'number');
    if (!firstConfirmed) return;
    setLoadingOlder(true);
    try {
      const { data } = await chatAPI.getMessages(match.id, firstConfirmed.id);
      if (listRef.current) scrollRestoreRef.current = listRef.current.scrollHeight - listRef.current.scrollTop;
      updateMessages((prev) => mergeMessages(prev, data));
      setHasMore(data.length >= PAGE_SIZE);
    } catch (err) {
      toast.error(apiErrorMessage(err, 'Não foi possível carregar as mensagens antigas.'));
    } finally {
      setLoadingOlder(false);
    }
  }, [hasMore, loadingOlder, match, toast, updateMessages]);

  const handleScroll = (e) => {
    const el = e.currentTarget;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    stickToBottomRef.current = distanceFromBottom < 120;
    if (distanceFromBottom < 80) emitMarkRead();
    if (el.scrollTop < 80) loadOlder();
  };

  const sendTyping = (isTyping) => {
    const t = Date.now();
    if (isTyping && t - sentTypingRef.current < 2000) return;
    sentTypingRef.current = isTyping ? t : 0;
    socketRef.current?.send({ type: 'typing', is_typing: isTyping });
  };

  const handleInputChange = (e) => {
    const val = e.target.value.slice(0, MAX_LENGTH);
    const grew = val.length > newMessage.length;
    setNewMessage(val);
    if (!val.trim()) sendTyping(false);
    else if (grew) sendTyping(true);
    // altura automática (até ~5 linhas)
    e.target.style.height = 'auto';
    e.target.style.height = `${Math.min(e.target.scrollHeight, 132)}px`;
  };

  const sendMessage = (e) => {
    e?.preventDefault();
    const text = newMessage.trim();
    if (!text || !match) return;
    const msg = {
      id: newClientId(),
      client_id: null,
      content: text,
      sender_id: myId,
      created_at: new Date().toISOString(),
      kind: 'text',
      is_read: false,
      reactions: {},
      status: 'pending',
    };
    msg.client_id = msg.id;
    stickToBottomRef.current = true;
    updateMessages((prev) => [...prev, msg]);
    transmit(msg);
    sendTyping(false);
    setNewMessage('');
    if (inputRef.current) inputRef.current.style.height = 'auto';
  };

  const retryMessage = (msg) => {
    updateMessages((prev) => prev.map((m) => (m.client_id === msg.client_id ? { ...m, status: 'pending' } : m)));
    transmit(msg);
  };

  const react = (messageId, emoji) => {
    if (!socketRef.current?.send({ type: 'reaction', message_id: messageId, emoji })) {
      toast.error('Sem conexão. Tente de novo em instantes.');
    }
  };

  const handleUnmatch = async ({ reason, farewell }) => {
    if (!match) return;
    setIsUnmatching(true);
    endingByMeRef.current = true;
    try {
      await matchingAPI.unmatch(match.id, { reason, farewell });
      await markEndedMatchSeen(match.id);
      socketRef.current?.close();
      chatCache.match = null;
      chatCache.messages = [];
      await loadProfile();
      navigate('/discover', { replace: true });
    } catch (err) {
      endingByMeRef.current = false;
      toast.error(apiErrorMessage(err, 'Não foi possível encerrar o match.'));
      setIsUnmatching(false);
    }
  };

  const leaveAfterSafetyAction = async (message) => {
    await markEndedMatchSeen(match?.id);
    socketRef.current?.close();
    chatCache.match = null;
    chatCache.messages = [];
    await loadProfile();
    toast.success(message);
    navigate('/discover', { replace: true });
  };

  const handleBlock = async () => {
    if (!otherUser) return;
    endingByMeRef.current = true;
    try {
      await safetyAPI.block(otherUser.user_id);
      setConfirmBlock(false);
      await leaveAfterSafetyAction(`${otherUser.display_name} foi bloqueado(a). Vocês não vão mais se ver.`);
    } catch (err) {
      endingByMeRef.current = false;
      toast.error(apiErrorMessage(err));
    }
  };

  const handleReported = async ({ blocked }) => {
    setShowReport(false);
    if (blocked) {
      endingByMeRef.current = true;
      await leaveAfterSafetyAction('Denúncia enviada e perfil bloqueado. Obrigado por avisar.');
    } else {
      toast.success('Denúncia enviada. Obrigado por avisar.');
    }
  };

  const applySuggestion = (text) => {
    setNewMessage(text);
    requestAnimationFrame(() => {
      const el = inputRef.current;
      if (!el) return;
      el.focus();
      el.setSelectionRange(text.length, text.length);
      el.style.height = 'auto';
      el.style.height = `${Math.min(el.scrollHeight, 132)}px`;
    });
  };

  // ------------------------------------------------------------------ derivados

  const otherUser = match
    ? (match.user_1_id !== myId ? match.profile_user_1 : match.profile_user_2)
    : null;
  const otherPhoto = otherUser?.photos?.find((p) => p.is_primary)?.image || otherUser?.photos?.[0]?.image || null;

  const hasTextMessage = useMemo(() => messages.some((m) => m.kind === 'text' && typeof m.id === 'number'), [messages]);
  const deadline = match?.first_message_deadline && !hasTextMessage ? new Date(match.first_message_deadline).getTime() : null;
  const lastText = useMemo(() => [...messages].reverse().find((m) => m.kind === 'text'), [messages]);
  const isStale = !!lastText && now - new Date(lastText.created_at).getTime() > 7 * 24 * 3600000;

  const suggestions = useMemo(() => {
    const prompts = otherUser?.prompts || [];
    const items = prompts.slice(0, 3).map((p) => ({
      key: `p-${p.id}`,
      label: p.question,
      text: `Vi sua resposta sobre "${p.question}" e fiquei curioso(a): `,
    }));
    if (otherUser?.job_title) {
      items.push({ key: 'job', label: `Trabalho: ${otherUser.job_title}`, text: `Como é trabalhar como ${otherUser.job_title}? ` });
    }
    if (!items.length) {
      items.push({ key: 'weekend', label: 'Fim de semana ideal', text: 'Como seria o seu fim de semana ideal? ' });
    }
    return items;
  }, [otherUser]);

  const likeCommentLabel = useCallback((msg) => {
    const [type, rawId] = (msg.context || '').split(':');
    const id = Number(rawId);
    const mine = msg.sender_id === myId;
    const targetProfile = mine ? otherUser : profile;
    if (type === 'prompt') {
      const prompt = targetProfile?.prompts?.find((p) => p.id === id);
      const about = prompt ? `: “${prompt.question}”` : '';
      return mine ? `Você comentou a resposta${about}` : `Comentou sua resposta${about}`;
    }
    if (type === 'photo') return mine ? 'Você comentou uma foto' : 'Comentou sua foto';
    return mine ? 'Seu comentário no like' : 'Comentário no like';
  }, [myId, otherUser, profile]);

  // ------------------------------------------------------------------ render

  if (ended) {
    return (
      <MatchEndedScreen
        ended={ended}
        onContinue={async () => {
          await markEndedMatchSeen(ended.id);
          chatCache.match = null;
          chatCache.messages = [];
          navigate('/discover', { replace: true });
        }}
      />
    );
  }

  if (isLoading || !match) {
    return (
      <div className="min-h-dvh bg-canvas flex items-center justify-center">
        <div className="flex flex-col items-center gap-4 animate-fade-in">
          <Loader2 className="w-10 h-10 text-purple-400 animate-spin" />
          <p className="text-gray-400">Carregando conversa...</p>
        </div>
      </div>
    );
  }

  const activity = otherUser?.activity_status;

  return (
    <div className="h-dvh bg-canvas flex overflow-hidden">
      <NavSidebar />
      {/* No computador, a conversa fica numa coluna central com a barra lateral */}
      <div className="flex-1 min-w-0 flex justify-center md:bg-surface-sunken">
        <div className="h-full w-full md:max-w-[760px] flex flex-col bg-canvas md:border-x md:border-line/10 relative">
          {/* Cabeçalho */}
          <header
            className="flex items-center gap-3 px-4 pb-3 glass-strong border-b border-line/15 flex-shrink-0 relative z-30"
            style={{ paddingTop: 'calc(var(--sat) + 14px)' }}
          >
            <button onClick={() => navigate('/discover')} className="md:hidden p-1 text-gray-400 hover:text-gray-100 transition-colors" aria-label="Voltar">
              <ArrowLeft className="w-6 h-6" />
            </button>

            <button
              type="button"
              className="flex items-center gap-3 flex-1 min-w-0 text-left hover:bg-fg/5 rounded-xl p-1 transition-colors"
              onClick={() => setShowProfile(true)}
            >
              <div className="relative w-10 h-10 flex-shrink-0">
                <div className="w-10 h-10 rounded-full overflow-hidden border-2 border-purple-500/30">
                  {otherPhoto ? (
                    <img src={otherPhoto} alt={otherUser?.display_name} className="w-full h-full object-cover" />
                  ) : (
                    <div className="w-full h-full gradient-bg flex items-center justify-center"><User className="w-5 h-5 text-white" /></div>
                  )}
                </div>
                {activity === 'online' && (
                  <span className="absolute bottom-0 right-0 w-3 h-3 rounded-full bg-green-400 border-2 border-surface-sunken" />
                )}
              </div>
              <div className="min-w-0">
                <h2 className="text-sm font-semibold truncate flex items-center gap-1">
                  {otherUser?.display_name || 'Seu match'}
                  {otherUser?.is_verified && <BadgeCheck className="w-4 h-4 text-sky-400 flex-shrink-0" aria-label="Perfil verificado" />}
                </h2>
                {isOtherTyping ? (
                  <span className="text-xs text-purple-400 italic">digitando...</span>
                ) : (
                  <span className="text-xs text-gray-500">{ACTIVITY_LABEL[activity] || 'Toque para ver o perfil'}</span>
                )}
              </div>
            </button>

            <div className="relative">
              <button
                onClick={() => setMenuOpen((v) => !v)}
                className="p-2 rounded-xl text-gray-400 hover:text-gray-100 hover:bg-fg/5 transition-all"
                aria-label="Mais opções"
                aria-expanded={menuOpen}
              >
                <MoreVertical className="w-5 h-5" />
              </button>
              {menuOpen && (
                <>
                  <div className="fixed inset-0 z-40" onClick={() => setMenuOpen(false)} />
                  <div className="absolute right-0 top-full mt-2 z-50 w-56 glass-strong rounded-2xl p-1.5 shadow-2xl animate-fade-in" role="menu">
                    <MenuItem icon={Eye} label="Ver perfil" onClick={() => { setMenuOpen(false); setShowProfile(true); }} />
                    <MenuItem icon={HeartCrack} label="Encerrar match" onClick={() => { setMenuOpen(false); setShowUnmatch(true); }} />
                    <div className="h-px bg-[rgba(139,92,246,0.15)] my-1" />
                    <MenuItem icon={UserX} label="Bloquear" danger onClick={() => { setMenuOpen(false); setConfirmBlock(true); }} />
                    <MenuItem icon={Flag} label="Denunciar" danger onClick={() => { setMenuOpen(false); setShowReport(true); }} />
                  </div>
                </>
              )}
            </div>
          </header>

          {/* Avisos */}
          {!connected && (
            <div className="flex items-center justify-center gap-2 px-4 py-1.5 text-xs bg-amber-500/10 text-amber-400 border-b border-amber-500/20 flex-shrink-0">
              <WifiOff className="w-3.5 h-3.5" /> Reconectando... suas mensagens saem assim que a conexão voltar.
            </div>
          )}
          {deadline && (
            <div className="flex items-center gap-2 px-4 py-2 text-xs bg-purple-500/10 text-purple-300 border-b border-line/15 flex-shrink-0">
              <Clock className="w-4 h-4 flex-shrink-0" />
              <span>
                Faltam <strong>{formatRemaining(deadline - now)}</strong> para a primeira mensagem. Sem ela, o match expira e vocês voltam a explorar.
              </span>
            </div>
          )}
          {!deadline && isStale && (
            <div className="flex items-center gap-2 px-4 py-2 text-xs bg-fg/5 text-gray-400 border-b border-line/15 flex-shrink-0">
              <Sparkles className="w-4 h-4 flex-shrink-0 text-purple-400" />
              <span>A conversa está parada há mais de uma semana. Puxe um assunto abaixo, ou encerre com carinho pelo menu.</span>
            </div>
          )}

          {/* Mensagens */}
          <div ref={listRef} onScroll={handleScroll} className="flex-1 overflow-y-auto px-4 py-4 overscroll-contain">
            {loadingOlder && (
              <div className="flex justify-center py-2"><Loader2 className="w-5 h-5 animate-spin text-purple-400" /></div>
            )}
            {!hasMore && messages.length >= PAGE_SIZE && (
              <p className="text-center text-[11px] text-gray-600 py-2">Início da conversa</p>
            )}

            {messages.length === 0 && (
              <div className="flex flex-col items-center justify-center text-center py-12 h-full animate-fade-in">
                <div className="w-16 h-16 rounded-full gradient-bg flex items-center justify-center mb-4 animate-pulse-glow">
                  <svg viewBox="0 0 24 24" className="w-8 h-8 text-white fill-white" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
                    <path d="M12 21.593c-5.63-5.539-11-10.297-11-14.402 0-3.791 3.068-5.191 5.281-5.191 1.312 0 4.151.501 5.719 4.457 1.59-3.968 4.464-4.447 5.726-4.447 2.54 0 5.274 1.621 5.274 5.181 0 4.069-5.136 8.625-11 14.402z" />
                  </svg>
                </div>
                <h3 className="font-semibold text-lg mb-2">Vocês deram match!</h3>
                <p className="text-gray-400 text-sm max-w-xs">
                  Este é o seu único match agora. Mande a primeira mensagem e comece uma conexão de verdade.
                </p>
              </div>
            )}

            {messages.map((msg, index) => {
              const prevMsg = messages[index - 1];
              const nextMsg = messages[index + 1];
              const isMine = msg.sender_id === myId;
              const isFirstInGroup = !prevMsg || prevMsg.sender_id !== msg.sender_id || prevMsg.kind !== msg.kind;
              const isLastInGroup = !nextMsg || nextMsg.sender_id !== msg.sender_id || nextMsg.kind !== msg.kind;
              const showDateSep = msg.created_at && (!prevMsg || !isSameDay(prevMsg.created_at, msg.created_at));
              return (
                <div key={msg.client_id || msg.id}>
                  {showDateSep && (
                    <div className="flex items-center gap-3 my-4">
                      <div className="flex-1 h-px bg-[rgba(139,92,246,0.15)]" />
                      <span className="text-xs text-gray-500 font-medium px-2">{formatDateSeparator(msg.created_at)}</span>
                      <div className="flex-1 h-px bg-[rgba(139,92,246,0.15)]" />
                    </div>
                  )}
                  <MessageBubble
                    msg={msg}
                    isMine={isMine}
                    myId={myId}
                    isFirstInGroup={isFirstInGroup}
                    isLastInGroup={isLastInGroup}
                    wasRead={isMine && msg.is_read}
                    contextLabel={msg.kind === 'like_comment' ? likeCommentLabel(msg) : null}
                    canReact={connected}
                    onReact={react}
                    onRetry={retryMessage}
                  />
                </div>
              );
            })}

            {isOtherTyping && (
              <div className="flex justify-start mb-3 animate-fade-in" aria-live="polite">
                <div className="bg-surface-2 border border-line/15 px-4 py-3 rounded-2xl rounded-bl-md flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-purple-400 animate-bounce" style={{ animationDelay: '0ms' }} />
                  <span className="w-2 h-2 rounded-full bg-purple-400 animate-bounce" style={{ animationDelay: '150ms' }} />
                  <span className="w-2 h-2 rounded-full bg-purple-400 animate-bounce" style={{ animationDelay: '300ms' }} />
                </div>
              </div>
            )}
          </div>

          {/* Sugestões de assunto: conversa vazia ou parada */}
          {(!hasTextMessage || isStale) && !newMessage && (
            <div className="flex gap-2 overflow-x-auto hide-scrollbar px-4 py-2 border-t border-line/10 flex-shrink-0">
              {suggestions.map((s) => (
                <button
                  key={s.key}
                  type="button"
                  onClick={() => applySuggestion(s.text)}
                  className="flex-shrink-0 max-w-[240px] truncate px-3 py-2 rounded-full text-xs border border-line/30 text-purple-300 hover:bg-purple-500/10 transition-colors"
                >
                  💬 {s.label}
                </button>
              ))}
            </div>
          )}

          {/* Campo de mensagem */}
          <form
            onSubmit={sendMessage}
            className="flex items-end gap-3 px-4 pt-3 border-t border-line/15 bg-surface-sunken flex-shrink-0"
            style={{ paddingBottom: 'max(0.75rem, calc(var(--sab) + 0.5rem))' }}
          >
            <div className="flex-1 min-w-0">
              <textarea
                id="chat-input"
                ref={inputRef}
                rows={1}
                value={newMessage}
                onChange={handleInputChange}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                    e.preventDefault();
                    sendMessage();
                  }
                }}
                placeholder="Escreva uma mensagem..."
                className="input-field w-full !rounded-3xl resize-none !py-3 leading-snug"
                autoComplete="off"
                maxLength={MAX_LENGTH}
                aria-label="Mensagem"
              />
              {newMessage.length > MAX_LENGTH - 200 && (
                <p className="text-[11px] text-gray-500 text-right mt-1">{newMessage.length}/{MAX_LENGTH}</p>
              )}
            </div>
            <button
              id="chat-send"
              type="submit"
              disabled={!newMessage.trim()}
              className="w-12 h-12 mb-0.5 rounded-full gradient-bg flex items-center justify-center text-white disabled:opacity-30 hover:scale-105 active:scale-95 transition-transform flex-shrink-0"
              aria-label="Enviar"
            >
              <Send className="w-5 h-5" />
            </button>
          </form>

          {/* Modais */}
          {showUnmatch && (
            <UnmatchModal
              partnerName={otherUser?.display_name}
              busy={isUnmatching}
              onCancel={() => setShowUnmatch(false)}
              onConfirm={handleUnmatch}
            />
          )}

          {confirmBlock && (
            <Portal><div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-6 animate-fade-in">
              <div className="glass-strong rounded-2xl p-6 max-w-sm w-full animate-fade-in-up">
                <h3 className="text-lg font-bold mb-2">Bloquear {otherUser?.display_name}?</h3>
                <p className="text-sm text-gray-400 mb-6 leading-relaxed">
                  O match é encerrado e vocês não vão mais se ver no app. A pessoa não é avisada do bloqueio. Você pode desbloquear depois em Perfil.
                </p>
                <div className="flex gap-3">
                  <button onClick={() => setConfirmBlock(false)} className="back-button-intercept btn-secondary flex-1 !py-3"><span>Cancelar</span></button>
                  <button onClick={handleBlock} className="flex-1 py-3 rounded-full bg-red-600 text-white font-semibold hover:bg-red-500 transition-colors">
                    Bloquear
                  </button>
                </div>
              </div>
            </div></Portal>
          )}

          {showReport && otherUser && (
            <ReportModal
              userId={otherUser.user_id}
              name={otherUser.display_name}
              onClose={() => setShowReport(false)}
              onDone={handleReported}
            />
          )}

          {showProfile && otherUser && (
            <ProfilePreviewModal profile={otherUser} onClose={() => setShowProfile(false)} />
          )}
        </div>
      </div>
    </div>
  );
}

function MenuItem({ icon: Icon, label, onClick, danger }) {
  return (
    <button
      type="button"
      role="menuitem"
      onClick={onClick}
      className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm transition-colors ${
        danger ? 'text-red-400 hover:bg-red-500/10' : 'text-gray-200 hover:bg-fg/5'
      }`}
    >
      <Icon className="w-4 h-4" />
      {label}
    </button>
  );
}
