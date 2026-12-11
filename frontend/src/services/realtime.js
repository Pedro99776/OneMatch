import { API_BASE_URL, authAPI } from './api';

// Código de fechamento usado pelo servidor quando a conexão não é permitida
export const CLOSE_NOT_ALLOWED = 4403;

/**
 * Endereço base do WebSocket, derivado da URL da API:
 *   https://api.exemplo.com  ->  wss://api.exemplo.com
 *   http://127.0.0.1:8000    ->  ws://127.0.0.1:8000
 * Sem VITE_API_URL (dev com proxy do Vite), usa o próprio host da página.
 */
function wsBaseUrl() {
  if (API_BASE_URL) {
    return API_BASE_URL.replace(/^http(s?):\/\//, (_, s) => `ws${s}://`).replace(/\/$/, '');
  }
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${protocol}//${window.location.host}`;
}

/**
 * Abre um WebSocket autenticado por ticket de uso curto (60 s).
 * O ticket é pedido pela API, que renova o access token sozinha se preciso;
 * assim o JWT nunca vai na URL e um token expirado não impede a conexão.
 *
 * @param {string} path ex.: '/ws/chat/12/'
 * @param {Promise<string>|null} ticketPromise ticket já pedido (ver fetchWsTicket)
 * @returns {Promise<WebSocket|null>} null se não houver sessão
 */
/**
 * Pede um ticket de WebSocket. Permite pedir antes de saber o endereço da
 * conexão (em paralelo com outras chamadas) e passar em options.ticket.
 */
export async function fetchWsTicket() {
  const { data } = await authAPI.getWsTicket();
  return data.ticket;
}

export async function openAuthenticatedSocket(path, ticketPromise = null) {
  try {
    const ticket = ticketPromise ? await ticketPromise : await fetchWsTicket();
    return new WebSocket(`${wsBaseUrl()}${path}?ticket=${encodeURIComponent(ticket)}`);
  } catch (err) {
    if (err?.response?.status === 401) return null;
    throw err;
  }
}

/**
 * Conexão resiliente: reconecta com espera exponencial (1s, 2s, 4s... até 30s),
 * pausa quando o app vai para segundo plano e retoma ao voltar.
 * Ao chamar close(), nunca mais reconecta (evita sockets "fantasmas" após sair da tela).
 *
 * Com closeWhenHidden=true, o socket é fechado quando o app vai para segundo
 * plano. O servidor usa a conexão do chat como sinal de presença: socket aberto
 * com o app minimizado faria o push de mensagem nova não ser enviado.
 *
 * @param {string} path
 * @param {{onOpen?:(ws:WebSocket, isReconnect:boolean)=>void, onMessage?:(data:any)=>void, onClose?:(ev:CloseEvent)=>void}} handlers
 * @param {{closeWhenHidden?: boolean, ticket?: Promise<string>}} options
 *   ticket: ticket já pedido, usado só na primeira conexão
 */
export function createReconnectingSocket(path, handlers = {}, options = {}) {
  let ws = null;
  let firstTicket = options.ticket || null;
  let closedByUser = false;
  let retry = 0;
  let timer = null;
  let hasOpenedBefore = false;
  let connecting = false;

  const schedule = () => {
    if (closedByUser || document.visibilityState === 'hidden') return;
    clearTimeout(timer);
    const wait = Math.min(1000 * 2 ** retry, 30000);
    retry += 1;
    timer = setTimeout(connect, wait);
  };

  async function connect() {
    if (closedByUser || connecting) return;
    if (ws && (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING)) return;
    connecting = true;
    let socket = null;
    try {
      const ticket = firstTicket;
      firstTicket = null; // reconexões pedem um ticket novo
      socket = await openAuthenticatedSocket(path, ticket);
    } catch {
      socket = null;
    } finally {
      connecting = false;
    }
    if (closedByUser) {
      socket?.close();
      return;
    }
    if (!socket) {
      schedule();
      return;
    }
    ws = socket;

    socket.onopen = () => {
      retry = 0;
      const isReconnect = hasOpenedBefore;
      hasOpenedBefore = true;
      handlers.onOpen?.(socket, isReconnect);
    };
    socket.onmessage = (event) => {
      let data;
      try {
        data = JSON.parse(event.data);
      } catch {
        return;
      }
      handlers.onMessage?.(data);
    };
    socket.onclose = (event) => {
      if (ws === socket) ws = null;
      handlers.onClose?.(event);
      // 4403 = servidor recusou de vez (match encerrado, sem acesso): não insiste
      if (event.code === CLOSE_NOT_ALLOWED) {
        closedByUser = true;
        document.removeEventListener('visibilitychange', onVisibility);
        return;
      }
      if (!closedByUser) schedule();
    };
  }

  const onVisibility = () => {
    if (document.visibilityState === 'visible') {
      retry = 0;
      clearTimeout(timer);
      connect();
    } else if (options.closeWhenHidden) {
      clearTimeout(timer);
      ws?.close(); // onclose não reagenda enquanto estiver oculto
    }
  };
  document.addEventListener('visibilitychange', onVisibility);

  connect();

  return {
    send(payload) {
      if (ws?.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify(payload));
        return true;
      }
      return false;
    },
    isOpen() {
      return ws?.readyState === WebSocket.OPEN;
    },
    close() {
      closedByUser = true;
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisibility);
      ws?.close();
      ws = null;
    },
  };
}
