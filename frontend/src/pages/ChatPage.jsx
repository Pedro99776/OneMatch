import { useState, useEffect, useLayoutEffect, useRef, useCallback, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { markExploreUnlocked } from '../components/nav/useNavItems';
import {
  Send, ArrowLeft, User, MoreVertical, BadgeCheck, UserX, Flag, DoorOpen, Eye, WifiOff,
  X, CalendarDays,
} from 'lucide-react';
import { matchingAPI, chatAPI, safetyAPI, profileAPI, apiErrorMessage } from '../services/api';
import { createReconnectingSocket, fetchWsTicket } from '../services/realtime';
import { chatCache, mergeMessages, setChatUnread } from '../services/chatCache';
import { onNotification } from '../services/notifications';
import { getUnseenEndedMatch, markEndedMatchSeen } from '../services/endedMatch';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import ProfilePreviewModal from '../components/profile/ProfilePreviewModal';
import ProfileDetails from '../components/profile/ProfileDetails';
import NavSidebar from '../components/NavSidebar';
import MessageBubble from '../components/chat/MessageBubble';
import OriginQuote from '../components/chat/OriginCard';
import DeadlineRing from '../components/chat/DeadlineRing';
import TypingDots from '../components/chat/TypingDots';
import UnmatchModal from '../components/chat/UnmatchModal';
import MatchEndedScreen from '../components/chat/MatchEndedScreen';
import DateCard, { UpcomingDate } from '../components/chat/DateCard';
import DateComposer from '../components/chat/DateComposer';
import PairQuestion from '../components/chat/PairQuestion';
import { fieldsFromDate, safetyText, shareSafetyText } from '../services/dates';
import haptic from '../services/haptics';
import ReportModal from '../components/safety/ReportModal';
import Sheet from '../components/ui/Sheet';
import { Skeleton } from '../components/ui/Skeleton';
import '../styles/chat.css';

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

/** "Online há 5 minutos", "Online há 2 horas". */
function onlineAgo(minutes) {
  if (minutes == null) return 'Offline';
  if (minutes < 60) {
    const m = Math.max(1, Math.floor(minutes));
    return `Online há ${m} ${m === 1 ? 'minuto' : 'minutos'}`;
  }
  const h = Math.floor(minutes / 60);
  return `Online há ${h} ${h === 1 ? 'hora' : 'horas'}`;
}

function formatRemaining(ms) {
  if (ms <= 0) return 'menos de 1 minuto';
  const hours = Math.floor(ms / 3600000);
  const minutes = Math.floor((ms % 3600000) / 60000);
  if (hours >= 1) return `${hours}h${minutes ? ` ${minutes}min` : ''}`;
  return `${Math.max(1, minutes)} min`;
}

const newClientId = () => `c-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

// Resumo honesto do que foi vivido, para a janela de encerrar.
// Com mensagens antigas ainda não carregadas, o número vira "pelo menos".
function conversationSummary(createdAt, count, partial, now) {
  if (!createdAt) return null;
  const days = Math.floor((now - new Date(createdAt).getTime()) / 86400000);
  if (Number.isNaN(days)) return null;
  if (count === 0) {
    if (days < 1) return 'Vocês deram match hoje e ainda não trocaram mensagens.';
    return `Vocês deram match há ${days === 1 ? '1 dia' : `${days} dias`} e ainda não trocaram mensagens.`;
  }
  const daysText = days < 1 ? 'Menos de um dia de conversa' : days === 1 ? '1 dia de conversa' : `${days} dias de conversa`;
  const countText = `${partial ? 'pelo menos ' : ''}${count} ${count === 1 ? 'mensagem trocada' : 'mensagens trocadas'}`;
  return `${daysText}, ${countText}.`;
}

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

// Coração de um traço só (o mesmo da marca), desenhado uma vez
const HEART = 'M57.5 91C55 89.3 52.5 87.6 50 86C22 66 8 50 10 33C12 18 26 10 38 12C46 13 50 20 50 27C50 20 54 13 62 12C74 10 88 18 90 33C92 50 78 66 50 86C47.5 87.6 45 89.3 42.5 91';

/** Formato da conversa enquanto ela chega: cabeçalho e algumas falas. */
function ChatSkeleton() {
  const rows = [
    { mine: false, w: '58%' },
    { mine: false, w: '42%' },
    { mine: true, w: '50%' },
    { mine: false, w: '64%' },
    { mine: true, w: '36%' },
  ];
  return (
    <div className="h-dvh bg-canvas flex overflow-hidden" role="status" aria-label="Carregando conversa">
      <NavSidebar />
      <div className="flex-1 min-w-0 flex justify-center md:bg-surface-sunken">
        <div className="h-full w-full md:max-w-[760px] flex flex-col bg-canvas md:border-x md:border-line/10">
          <div className="flex items-center gap-3 px-4 pb-3 border-b border-line/10" style={{ paddingTop: 'calc(var(--sat) + 14px)' }}>
            <Skeleton className="w-11 h-11 !rounded-full" />
            <div className="space-y-2">
              <Skeleton className="h-4 w-28 !rounded-full" />
              <Skeleton className="h-3 w-20 !rounded-full" />
            </div>
          </div>
          <div className="flex-1 px-4 py-6 space-y-3 overflow-hidden">
            {rows.map((r, i) => (
              <div key={i} className={`flex ${r.mine ? 'justify-end' : 'justify-start'}`}>
                <Skeleton className="h-10 !rounded-3xl" style={{ width: r.w }} />
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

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
  // Presença ao vivo pelo socket: true na conversa, false saiu, null ainda sem aviso
  const [otherPresent, setOtherPresent] = useState(null);
  // Quando a outra pessoa saiu do chat (aviso ao vivo), para o "Online há x minutos"
  const [leftAt, setLeftAt] = useState(null);
  const [connected, setConnected] = useState(true);
  const [now, setNow] = useState(Date.now());

  const [menuOpen, setMenuOpen] = useState(false);
  const [showProfile, setShowProfile] = useState(false);
  // Computador: o perfil fica escondido e abre ao lado ao clicar no nome
  const [profilePanel, setProfilePanel] = useState(false);
  const [showUnmatch, setShowUnmatch] = useState(false);
  const [unmatchBusy, setUnmatchBusy] = useState(null); // null | 'end' | 'pause'
  const isDesktop = useIsDesktop();
  const [showReport, setShowReport] = useState(false);
  const [confirmBlock, setConfirmBlock] = useState(false);
  const [ended, setEnded] = useState(null); // dados do match encerrado pela outra pessoa
  // Encontro: janela de proposta ({initial, counterTo}), card em ação e confirmação de desmarcar
  const [composer, setComposer] = useState(null);
  const [dateBusy, setDateBusy] = useState(null);
  const [confirmCancel, setConfirmCancel] = useState(null);
  // Pergunta a dois escondida pela pessoa (por etapa: volta quando algo muda)
  const [pairDismissed, setPairDismissed] = useState(() => {
    try { return localStorage.getItem(`onematch-pairq-${chatCache.match?.id}`) || ''; } catch { return ''; }
  });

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
  const asideRef = useRef(null);
  // Só mensagens que chegam depois da abertura entram com animação
  const liveSinceRef = useRef(Date.now());
  const messagesRef = useRef(messages);
  messagesRef.current = messages;

  const updateMessages = useCallback((updater) => {
    setMessages((prev) => {
      const next = typeof updater === 'function' ? updater(prev) : updater;
      chatCache.messages = next;
      return next;
    });
  }, []);

  // Card de encontro: aplica o estado novo (ou só parte dele)
  const patchDate = useCallback((messageId, date) => {
    updateMessages((prev) => prev.map((m) => (m.id === messageId && m.date ? { ...m, date: { ...m.date, ...date } } : m)));
  }, [updateMessages]);

  // Proposta nova substitui as que estavam pendentes
  const markReplaced = useCallback((ids) => {
    if (!ids?.length) return;
    updateMessages((prev) => prev.map((m) => (
      ids.includes(m.id) && m.date?.status === 'pending' ? { ...m, date: { ...m.date, status: 'replaced' } } : m
    )));
  }, [updateMessages]);

  const setPairQuestion = useCallback((pairQuestion) => {
    setMatch((m) => {
      if (!m) return m;
      const next = { ...m, pair_question: pairQuestion };
      chatCache.match = next;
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
          date: data.date || null,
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
            // Mantém a mesma chave da versão pendente: a bolha não remonta
            return mergeMessages(next, [{ ...incoming, client_id: data.client_id }]);
          }
          return mergeMessages(prev, [incoming]);
        });
        markReplaced(data.replaced);
        if (data.sender_id !== myId) {
          setOtherPresent(true);
          setIsOtherTyping(false);
          if (stickToBottomRef.current) emitMarkRead();
        }
        setMatch((m) => (m && !m.has_conversation_started && incoming.kind === 'text'
          ? { ...m, has_conversation_started: true, first_message_deadline: null } : m));
        break;
      }
      case 'presence':
        setOtherPresent(!!data.present);
        setLeftAt(data.present ? null : Date.now());
        if (!data.present) setIsOtherTyping(false);
        break;
      case 'typing':
        if (data.is_typing) setOtherPresent(true);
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
      case 'date_status':
        patchDate(data.message_id, data.date);
        if (data.date?.status === 'accepted') haptic.light();
        break;
      case 'pair_question':
        setPairQuestion(data.pair_question);
        break;
      default:
        break;
    }
  }, [emitMarkRead, handleMatchEnded, markFailed, markReplaced, myId, patchDate, setPairQuestion, toast, updateMessages]);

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
      liveSinceRef.current = Date.now();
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
          setOtherPresent(null);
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

  // Pergunta a dois escondida: lembrada por match
  useEffect(() => {
    if (!match?.id) return;
    try { setPairDismissed(localStorage.getItem(`onematch-pairq-${match.id}`) || ''); } catch { /* ignora */ }
  }, [match?.id]);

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
      if (data.match_id !== chatCache.match?.id) return;
      if (data.type === 'new_message' && data.message) {
        updateMessages((prev) => mergeMessages(prev, [data.message]));
        markReplaced(data.replaced);
      } else if (data.type === 'date_status') {
        patchDate(data.message_id, data.date);
      } else if (data.type === 'pair_question') {
        // O aviso não traz as respostas: busca a visão desta pessoa
        chatAPI.getCurrent().then((resp) => {
          if (resp.status === 200 && resp.data.match?.id === chatCache.match?.id) {
            setPairQuestion(resp.data.match.pair_question);
          }
        }).catch(() => {});
      }
    });
  }, [markReplaced, patchDate, setPairQuestion, updateMessages]);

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

  const handleUnmatch = async ({ reason, farewell, pause }) => {
    if (!match || unmatchBusy) return;
    setUnmatchBusy(pause ? 'pause' : 'end');
    endingByMeRef.current = true;
    try {
      await matchingAPI.unmatch(match.id, { reason, farewell });
    } catch (err) {
      endingByMeRef.current = false;
      toast.error(apiErrorMessage(err, 'Não foi possível encerrar o match.'));
      setUnmatchBusy(null);
      return;
    }
    // O match já acabou: se a pausa falhar, avisa e segue
    if (pause) {
      try {
        // Mesma chamada do ajuste "Pausar meu perfil" em Privacidade
        await profileAPI.patchMe({ is_paused: true });
        toast.success('Match encerrado e perfil pausado. Volte quando quiser.');
      } catch {
        toast.error('O match foi encerrado, mas não deu para pausar o perfil. Dá para pausar em Perfil.');
      }
    }
    await markEndedMatchSeen(match.id);
    socketRef.current?.close();
    chatCache.match = null;
    chatCache.messages = [];
    await loadProfile();
    markExploreUnlocked();
    navigate('/discover', { replace: true, state: { matchEnded: true } });
  };

  const openProfile = () => {
    // No computador o perfil abre e fecha ao lado; no celular, numa janela
    if (isDesktop) setProfilePanel((open) => !open);
    else setShowProfile(true);
  };

  const leaveAfterSafetyAction = async (message) => {
    await markEndedMatchSeen(match?.id);
    socketRef.current?.close();
    chatCache.match = null;
    chatCache.messages = [];
    await loadProfile();
    toast.success(message);
    markExploreUnlocked();
    navigate('/discover', { replace: true, state: { matchEnded: true } });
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

  // ------------------------------------------------------------------ encontro

  const submitDate = async (data, rawFields) => {
    if (!match) return;
    const counterTo = composer?.counterTo ?? null;
    setComposer(null);
    const tempId = newClientId();
    const temp = {
      id: tempId,
      client_id: tempId,
      content: data.place,
      sender_id: myId,
      created_at: new Date().toISOString(),
      kind: 'date_proposal',
      is_read: false,
      reactions: {},
      status: 'pending',
      date: { id: null, status: 'pending', proposer_id: myId, responded_at: null, ...data },
    };
    stickToBottomRef.current = true;
    updateMessages((prev) => [...prev, temp]);
    try {
      const { data: resp } = await chatAPI.proposeDate(match.id, data);
      updateMessages((prev) => {
        const rest = prev.filter((m) => m.client_id !== tempId);
        // O aviso do socket pode ter chegado antes da resposta
        if (rest.some((m) => m.id === resp.message.id)) return rest;
        return mergeMessages(rest, [{ ...resp.message, client_id: tempId }]);
      });
      markReplaced(resp.replaced);
      haptic.light();
    } catch (err) {
      updateMessages((prev) => prev.filter((m) => m.client_id !== tempId));
      toast.error(apiErrorMessage(err, 'Não deu para enviar a proposta.'));
      setComposer({ initial: rawFields, counterTo });
    }
  };

  const respondDate = async (msg, action) => {
    if (!match || dateBusy) return;
    const before = msg.date;
    const optimistic = { accept: 'accepted', decline: 'declined', cancel: 'cancelled' }[action];
    setDateBusy(msg.id);
    patchDate(msg.id, { status: optimistic });
    try {
      const { data } = await chatAPI.respondDate(match.id, msg.id, action);
      patchDate(msg.id, data.date);
      if (action === 'accept') haptic.light();
      if (action === 'cancel' && before.status === 'accepted') toast.success('Encontro desmarcado.');
    } catch (err) {
      patchDate(msg.id, before);
      toast.error(apiErrorMessage(err, 'Não deu para responder agora.'));
    } finally {
      setDateBusy(null);
    }
  };

  const warnSomeone = async (msg) => {
    try {
      const result = await shareSafetyText(safetyText(msg.date, otherUser?.display_name));
      if (result === 'copied') toast.success('Texto copiado. Cole na conversa com quem você confia.');
    } catch {
      toast.error('Não deu para copiar o texto.');
    }
  };

  const answerPair = async (answer) => {
    try {
      const { data } = await chatAPI.answerPairQuestion(match.id, answer);
      setPairQuestion(data.pair_question);
      if (data.pair_question?.revealed) haptic.light();
    } catch (err) {
      throw new Error(apiErrorMessage(err, 'Não deu para enviar. Tente de novo.'));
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
  // Os minutos vêm do servidor na hora em que o match carregou; daí o relógio soma
  const activityBaseAt = useMemo(() => Date.now(), [otherUser]);

  const hasTextMessage = useMemo(() => messages.some((m) => m.kind === 'text' && typeof m.id === 'number'), [messages]);
  const deadline = match?.first_message_deadline && !hasTextMessage ? new Date(match.first_message_deadline).getTime() : null;
  // Janela total do prazo (48 h desde o match), para o anel em volta da foto
  const deadlineTotal = deadline && match?.created_at ? deadline - new Date(match.created_at).getTime() : 48 * 3600000;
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

  // Última mensagem minha que a outra pessoa já leu: ganha a fotinho dela embaixo
  const lastReadMineId = useMemo(() => {
    for (let i = messages.length - 1; i >= 0; i--) {
      const m = messages[i];
      if (m.sender_id === myId && m.is_read && typeof m.id === 'number' && m.kind !== 'farewell' && m.kind !== 'date_proposal') return m.id;
    }
    return null;
  }, [messages, myId]);

  // Próximo encontro combinado (aparece no perfil ao lado, no computador)
  const upcomingDate = useMemo(() => {
    for (let i = messages.length - 1; i >= 0; i--) {
      const d = messages[i].date;
      if (d?.status === 'accepted' && new Date(d.starts_at).getTime() > now) return d;
    }
    return null;
  }, [messages, now]);

  const pairQuestion = match?.pair_question || null;
  const pairStage = pairQuestion
    ? `${pairQuestion.revealed ? 'revealed' : pairQuestion.my_answer ? 'waiting' : 'open'}${pairQuestion.they_answered ? '+' : ''}`
    : '';
  const showPair = !!pairQuestion && pairDismissed !== pairStage
    && (pairQuestion.revealed || new Date(pairQuestion.deadline).getTime() > now);
  const dismissPair = () => {
    setPairDismissed(pairStage);
    try { localStorage.setItem(`onematch-pairq-${match?.id}`, pairStage); } catch { /* sem espaço: só nesta sessão */ }
  };

  const summary = useMemo(() => {
    const exchanged = messages.filter((m) => m.kind !== 'farewell' && m.status !== 'failed').length;
    return conversationSummary(match?.created_at, exchanged, hasMore, now);
  }, [match?.created_at, messages, hasMore, now]);

  // ------------------------------------------------------------------ render

  if (ended) {
    return (
      <MatchEndedScreen
        ended={ended}
        onContinue={async () => {
          await markEndedMatchSeen(ended.id);
          chatCache.match = null;
          chatCache.messages = [];
          markExploreUnlocked();
          navigate('/discover', { replace: true, state: { matchEnded: true } });
        }}
      />
    );
  }

  if (isLoading || !match) return <ChatSkeleton />;

  // O aviso ao vivo vale mais que o status do carregamento da conversa
  let activity = otherUser?.activity_status;
  if (otherPresent === true) activity = 'online';
  else if (otherPresent === false && activity === 'online') activity = 'left';
  const otherName = otherUser?.display_name || 'Seu match';
  const remaining = deadline ? Math.min(deadlineTotal, Math.max(0, deadline - now)) : 0;

  const avatar = (
    <div className="relative w-10 h-10 flex-shrink-0">
      <div className="w-10 h-10 rounded-full overflow-hidden bg-surface-2">
        {otherPhoto ? (
          <img src={otherPhoto} alt={otherName} className="w-full h-full object-cover" />
        ) : (
          <div className="w-full h-full flex items-center justify-center"><User className="w-5 h-5 text-gray-500" /></div>
        )}
      </div>
      {activity === 'online' && (
        <span className="absolute bottom-0 right-0 w-3 h-3 rounded-full bg-green-400 border-2 border-canvas" />
      )}
    </div>
  );

  let subtitle;
  if (isOtherTyping) {
    subtitle = <span className="text-xs text-act-400">digitando…</span>;
  } else if (deadline) {
    subtitle = (
      <span className="text-xs text-gray-400">
        <span className="tabular-nums">{formatRemaining(remaining)}</span> para a primeira mensagem
      </span>
    );
  } else {
    let label = '';
    if (activity === 'online') label = 'Online agora';
    else if (activity === 'left') label = onlineAgo(leftAt ? (now - leftAt) / 60000 : 1);
    else if (activity === 'recent' && otherUser?.active_minutes_ago != null) {
      label = onlineAgo(otherUser.active_minutes_ago + Math.max(0, now - activityBaseAt) / 60000);
    } else if (activity) label = 'Offline';
    subtitle = <span className="text-xs text-gray-500">{label || (isDesktop ? 'Clique para ver o perfil' : 'Toque para ver o perfil')}</span>;
  }

  return (
    <div className="h-dvh bg-canvas flex overflow-hidden">
      <NavSidebar />
      <div className="flex-1 min-w-0 flex">
        {/* No computador: com o perfil aberto, a conversa fica numa coluna central e o
            perfil ao lado; com ele escondido, a conversa ocupa a tela toda */}
        <div className="flex-1 min-w-0 flex justify-center md:bg-surface-sunken">
          <div className={`h-full w-full flex flex-col bg-canvas relative ${
            profilePanel ? 'md:max-w-[760px] md:border-x md:border-line/10' : ''
          }`}>
            {/* Cabeçalho */}
            <header
              className="flex items-center gap-3 px-4 pb-3 bg-canvas border-b border-line/10 flex-shrink-0 relative z-30"
              style={{ paddingTop: 'calc(var(--sat) + 14px)' }}
            >
              <button onClick={() => navigate('/discover')} className="md:hidden p-1 text-gray-400 hover:text-gray-100 transition-colors" aria-label="Voltar">
                <ArrowLeft className="w-6 h-6" />
              </button>

              <button
                type="button"
                className="flex items-center gap-3 flex-1 min-w-0 text-left hover:bg-fg/5 rounded-2xl p-1 transition-colors"
                onClick={openProfile}
                aria-expanded={isDesktop ? profilePanel : undefined}
                title={isDesktop ? (profilePanel ? 'Esconder perfil' : 'Ver perfil') : undefined}
              >
                {deadline ? (
                  <DeadlineRing remainingMs={remaining} totalMs={deadlineTotal} size={48}>
                    {avatar}
                  </DeadlineRing>
                ) : avatar}
                <div className="min-w-0">
                  <h2 className="font-heading text-lg font-semibold leading-tight truncate flex items-center gap-1 text-gray-100">
                    <span className="truncate">{otherName}</span>
                    {otherUser?.is_verified && <BadgeCheck className="w-4 h-4 text-sky-400 flex-shrink-0" aria-label="Perfil verificado" />}
                  </h2>
                  {subtitle}
                </div>
              </button>

              <div className="relative">
                <button
                  onClick={() => setMenuOpen((v) => !v)}
                  className="p-2 rounded-full text-gray-400 hover:text-gray-100 hover:bg-fg/5 transition-colors"
                  aria-label="Mais opções"
                  aria-expanded={menuOpen}
                >
                  <MoreVertical className="w-5 h-5" />
                </button>
                {menuOpen && (
                  <>
                    <div className="fixed inset-0 z-40" onClick={() => setMenuOpen(false)} />
                    <div className="absolute right-0 top-full mt-2 z-50 w-56 bg-surface border border-line/15 rounded-2xl p-1.5 shadow-soft animate-fade-swap" role="menu">
                      <MenuItem
                        icon={Eye}
                        label={isDesktop && profilePanel ? 'Esconder perfil' : 'Ver perfil'}
                        onClick={() => { setMenuOpen(false); openProfile(); }}
                      />
                      <MenuItem icon={DoorOpen} label="Encerrar match" onClick={() => { setMenuOpen(false); setShowUnmatch(true); }} />
                      <div className="h-px bg-line/10 my-1" />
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
            {!deadline && isStale && (
              <div className="px-4 py-2 text-xs text-gray-400 bg-surface-sunken border-b border-line/10 flex-shrink-0">
                Faz uma semana que ninguém escreve. Quer puxar um assunto?
              </div>
            )}
            {showPair && (
              <PairQuestion
                state={pairQuestion}
                partnerName={otherName}
                now={now}
                onAnswer={answerPair}
                onDismiss={dismissPair}
              />
            )}

            {/* Mensagens */}
            <div ref={listRef} onScroll={handleScroll} className="flex-1 overflow-y-auto px-4 py-4 overscroll-contain">
              {loadingOlder && (
                <div className="flex flex-col gap-2 py-2" aria-hidden="true">
                  <Skeleton className="h-9 w-2/5 !rounded-3xl" />
                  <Skeleton className="h-9 w-1/3 !rounded-3xl self-end" />
                </div>
              )}
              {!hasMore && messages.length >= PAGE_SIZE && (
                <p className="text-center text-[11px] text-gray-500 py-2">Início da conversa</p>
              )}

              {messages.length === 0 && (
                <div className="flex flex-col items-center justify-center text-center py-12 h-full">
                  <svg viewBox="0 0 100 100" className="w-16 h-16 mb-5 text-act-400" fill="none" aria-hidden="true">
                    <path
                      d={HEART}
                      pathLength="1"
                      strokeDasharray="1"
                      stroke="currentColor"
                      strokeWidth="4"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      className="animate-draw"
                    />
                  </svg>
                  <h3 className="font-heading text-2xl font-semibold text-gray-100 mb-2">Você e {otherName}.</h3>
                  <p className="text-gray-400 text-sm max-w-xs leading-relaxed">
                    Qualquer um dos dois pode começar. Vocês têm até 48 horas para a primeira mensagem.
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
                const animate = msg.status === 'pending' || new Date(msg.created_at).getTime() > liveSinceRef.current;
                return (
                  <div key={msg.client_id || msg.id}>
                    {showDateSep && (
                      <div className="flex items-center gap-3 my-4">
                        <div className="flex-1 h-px bg-line/10" />
                        <span className="text-xs text-gray-500 font-medium px-2">{formatDateSeparator(msg.created_at)}</span>
                        <div className="flex-1 h-px bg-line/10" />
                      </div>
                    )}
                    {msg.kind === 'date_proposal' ? (
                      <DateCard
                        msg={msg}
                        isMine={isMine}
                        otherName={otherName}
                        now={now}
                        busy={dateBusy === msg.id}
                        animate={animate}
                        onAccept={() => respondDate(msg, 'accept')}
                        onOtherTime={() => setComposer({ initial: { ...fieldsFromDate(msg.date), time: '' }, counterTo: msg })}
                        onCancel={() => (msg.date.status === 'accepted' ? setConfirmCancel(msg) : respondDate(msg, 'cancel'))}
                        onWarn={() => warnSomeone(msg)}
                      />
                    ) : (
                    <MessageBubble
                      msg={msg}
                      isMine={isMine}
                      myId={myId}
                      isFirstInGroup={isFirstInGroup || msg.kind === 'like_comment'}
                      isLastInGroup={isLastInGroup}
                      readBy={msg.id === lastReadMineId ? { photo: otherPhoto, name: otherUser?.display_name } : null}
                      animate={animate}
                      canReact={connected}
                      onReact={react}
                      onRetry={retryMessage}
                      origin={msg.kind === 'like_comment'
                        ? <OriginQuote msg={msg} myId={myId} me={profile} other={otherUser} />
                        : null}
                    />
                    )}
                  </div>
                );
              })}

              {isOtherTyping && <TypingDots />}
            </div>

            {/* Sugestões de assunto: conversa vazia ou parada */}
            {(!hasTextMessage || isStale) && !newMessage && (
              <div className="flex gap-2 overflow-x-auto hide-scrollbar px-4 py-2 border-t border-line/10 flex-shrink-0">
                {suggestions.map((s) => (
                  <button
                    key={s.key}
                    type="button"
                    onClick={() => applySuggestion(s.text)}
                    className="flex-shrink-0 max-w-[240px] truncate px-3.5 py-2 rounded-full text-xs font-medium border border-line/15 text-gray-300 hover:bg-fg/5 hover:text-gray-100 transition-colors"
                  >
                    {s.label}
                  </button>
                ))}
              </div>
            )}

            {/* Campo de mensagem */}
            <form
              onSubmit={sendMessage}
              className="flex items-end gap-3 px-4 pt-3 border-t border-line/10 bg-surface-sunken flex-shrink-0"
              style={{ paddingBottom: 'max(0.75rem, calc(var(--sab) + 0.5rem))' }}
            >
              <button
                type="button"
                onClick={() => setComposer({ initial: null, counterTo: null })}
                className="w-11 h-11 mb-1 -mr-1 rounded-full flex items-center justify-center text-gray-400 hover:text-gray-100 hover:bg-fg/5 transition-colors flex-shrink-0"
                aria-label="Propor encontro"
                title="Propor encontro"
              >
                <CalendarDays className="w-[22px] h-[22px]" />
              </button>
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
                  <p className="text-[11px] text-gray-500 text-right mt-1 tabular-nums">{newMessage.length}/{MAX_LENGTH}</p>
                )}
              </div>
              <button
                id="chat-send"
                type="submit"
                disabled={!newMessage.trim()}
                className="w-12 h-12 mb-0.5 rounded-full bg-act-500 hover:bg-act-600 flex items-center justify-center text-white disabled:opacity-30 active:scale-95 transition-[transform,background-color] motion-reduce:transition-none flex-shrink-0"
                aria-label="Enviar"
              >
                <Send className="w-5 h-5" />
              </button>
            </form>
          </div>
        </div>

        {/* Computador: perfil do match à direita, só quando aberto */}
        {isDesktop && otherUser && profilePanel && (
          <aside
            ref={asideRef}
            className="relative w-[340px] xl:w-[400px] flex-shrink-0 h-full overflow-y-auto hide-scrollbar border-l border-line/10 bg-canvas pb-10 animate-fade-swap"
            aria-label={`Perfil de ${otherName}`}
          >
            <div className="sticky top-0 z-10 flex justify-end p-3 pointer-events-none">
              <button
                type="button"
                onClick={() => setProfilePanel(false)}
                className="pointer-events-auto w-9 h-9 rounded-full bg-canvas/80 backdrop-blur border border-line/15 flex items-center justify-center text-gray-300 hover:text-gray-100 hover:bg-surface-2 transition-colors"
                aria-label="Esconder perfil"
                title="Esconder perfil"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="-mt-[60px]">
              <ProfileDetails
                profile={otherUser}
                afterHero={upcomingDate ? <div className="px-5 sm:px-6 pt-5"><UpcomingDate date={upcomingDate} /></div> : null}
              />
            </div>
          </aside>
        )}
      </div>

      {/* Janelas */}
      <UnmatchModal
        open={showUnmatch}
        partnerName={otherUser?.display_name}
        summary={summary}
        busy={unmatchBusy}
        onCancel={() => { if (!unmatchBusy) setShowUnmatch(false); }}
        onConfirm={handleUnmatch}
      />

      <Sheet
        open={confirmBlock}
        onClose={() => setConfirmBlock(false)}
        title={`Bloquear ${otherName}?`}
        maxWidth={440}
        footer={(
          <div className="flex gap-3">
            <button type="button" onClick={() => setConfirmBlock(false)} className="btn-secondary flex-1 !py-3"><span>Cancelar</span></button>
            <button
              type="button"
              onClick={handleBlock}
              className="flex-1 min-h-[48px] py-3 rounded-full bg-gray-100 text-canvas font-semibold hover:opacity-90 transition-opacity"
            >
              Bloquear
            </button>
          </div>
        )}
      >
        <p className="text-sm text-gray-400 leading-relaxed">
          O match é encerrado e vocês não vão mais se ver no app. A pessoa não é avisada do bloqueio. Você pode desbloquear depois em Perfil.
        </p>
      </Sheet>

      <DateComposer
        open={!!composer}
        initial={composer?.initial || null}
        partnerName={otherName}
        onClose={() => setComposer(null)}
        onSubmit={submitDate}
        onDecline={composer?.counterTo ? () => {
          const target = composer.counterTo;
          setComposer(null);
          respondDate(target, 'decline');
        } : null}
      />

      <Sheet
        open={!!confirmCancel}
        onClose={() => setConfirmCancel(null)}
        title="Desmarcar o encontro?"
        maxWidth={440}
        footer={(
          <div className="flex gap-3">
            <button type="button" onClick={() => setConfirmCancel(null)} className="btn-secondary flex-1 !py-3"><span>Manter</span></button>
            <button
              type="button"
              onClick={() => { const target = confirmCancel; setConfirmCancel(null); respondDate(target, 'cancel'); }}
              className="flex-1 min-h-[48px] py-3 rounded-full bg-gray-100 text-canvas font-semibold hover:opacity-90 transition-opacity"
            >
              Desmarcar
            </button>
          </div>
        )}
      >
        <p className="text-sm text-gray-400 leading-relaxed">
          {otherName} vê no card que o encontro foi desmarcado. Vocês podem combinar outro quando quiserem.
        </p>
      </Sheet>

      {showReport && otherUser && (
        <ReportModal
          userId={otherUser.user_id}
          name={otherUser.display_name}
          onClose={() => setShowReport(false)}
          onDone={handleReported}
        />
      )}

      {showProfile && !isDesktop && otherUser && (
        <ProfilePreviewModal profile={otherUser} onClose={() => setShowProfile(false)} />
      )}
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
