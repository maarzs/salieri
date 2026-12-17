import { useCallback, useEffect, useRef, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';

export type ConnectionState = 'disconnected' | 'connecting' | 'handshaking' | 'connected';

interface HandshakeAck {
  type: 'handshake_ack';
  protocol_version: number;
  heartbeat_interval: number;
  server_version: string;
  id?: string;
}

interface BackendStatus {
  running: boolean;
  port: number;
}

interface UseBackendReturn {
  connectionState: ConnectionState;
  protocolVersion: number;
  serverVersion: string;
  lastPong: number | null;
  send: (msg: Record<string, unknown>) => boolean;
  onMessage: (handler: (data: Record<string, unknown>) => void) => void;
}

const RECONNECT_DELAYS = [1000, 2000, 4000, 8000, 15000];
const HANDSHAKE_TIMEOUT = 5000;
const MISSED_PONGS_LIMIT = 3;
const CLIENT_PROTOCOL_VERSION = 1;

export function useBackend(): UseBackendReturn {
  const [connectionState, setConnectionState] = useState<ConnectionState>('disconnected');
  const [protocolVersion, setProtocolVersion] = useState(0);
  const [serverVersion, setServerVersion] = useState('');
  const [lastPong, setLastPong] = useState<number | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const heartbeatRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const handshakeTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const reconnectAttemptRef = useRef(0);
  const reconnectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const missedPongsRef = useRef(0);
  const msgIdRef = useRef(0);
  const messageHandlerRef = useRef<((data: Record<string, unknown>) => void) | null>(null);
  const mountedRef = useRef(true);
  const heartbeatIntervalRef = useRef(30);
  const pendingPingIdRef = useRef<string | null>(null);

  const cleanup = useCallback(() => {
    if (heartbeatRef.current) {
      clearInterval(heartbeatRef.current);
      heartbeatRef.current = null;
    }
    if (handshakeTimeoutRef.current) {
      clearTimeout(handshakeTimeoutRef.current);
      handshakeTimeoutRef.current = null;
    }
    if (wsRef.current) {
      wsRef.current.onopen = null;
      wsRef.current.onmessage = null;
      wsRef.current.onclose = null;
      wsRef.current.onerror = null;
      if (wsRef.current.readyState === WebSocket.OPEN ||
          wsRef.current.readyState === WebSocket.CONNECTING) {
        wsRef.current.close();
      }
      wsRef.current = null;
    }
  }, []);

  const scheduleReconnect = useCallback(() => {
    if (reconnectTimerRef.current) return;
    const attempt = reconnectAttemptRef.current;
    const delay = RECONNECT_DELAYS[Math.min(attempt, RECONNECT_DELAYS.length - 1)];
    console.log('[WS] Reconnecting in ' + delay + 'ms (attempt ' + (attempt + 1) + ')...');
    reconnectAttemptRef.current = attempt + 1;

    reconnectTimerRef.current = setTimeout(async () => {
      reconnectTimerRef.current = null;
      if (!mountedRef.current) return;
      try {
        const status = await invoke<BackendStatus>('get_backend_status');
        if (status.running) {
          connect(status.port);
        } else {
          scheduleReconnect();
        }
      } catch {
        scheduleReconnect();
      }
    }, delay);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const startHeartbeat = useCallback((intervalSec: number) => {
    if (heartbeatRef.current) clearInterval(heartbeatRef.current);
    missedPongsRef.current = 0;

    heartbeatRef.current = setInterval(() => {
      if (wsRef.current?.readyState === WebSocket.OPEN) {
        if (missedPongsRef.current >= MISSED_PONGS_LIMIT) {
          console.warn('[WS] Too many missed pongs, reconnecting...');
          cleanup();
          setConnectionState('disconnected');
          scheduleReconnect();
          return;
        }

        const pingId = 'ping-' + (++msgIdRef.current);
        pendingPingIdRef.current = pingId;
        missedPongsRef.current++;
        wsRef.current.send(JSON.stringify({ type: 'ping', id: pingId }));
      }
    }, intervalSec * 1000);
  }, [cleanup, scheduleReconnect]);

  const connect = useCallback((port: number) => {
    if (!mountedRef.current) return;
    cleanup();
    if (reconnectTimerRef.current) clearTimeout(reconnectTimerRef.current);
    reconnectTimerRef.current = null;

    setConnectionState('connecting');
    const ws = new WebSocket('ws://127.0.0.1:' + port);
    wsRef.current = ws;

    ws.onopen = () => {
      if (!mountedRef.current) return;
      console.log('[WS] Connected, sending handshake...');
      setConnectionState('handshaking');
      reconnectAttemptRef.current = 0;

      const handshakeId = 'hs-' + (++msgIdRef.current);
      ws.send(JSON.stringify({
        type: 'handshake',
        protocol_version: CLIENT_PROTOCOL_VERSION,
        heartbeat_interval: 30,
        id: handshakeId,
      }));

      handshakeTimeoutRef.current = setTimeout(() => {
        ws.close();
      }, HANDSHAKE_TIMEOUT);
    };

    ws.onmessage = (event) => {
      if (!mountedRef.current) return;
      try {
        const data = JSON.parse(event.data);

        if (data.type === 'handshake_ack') {
          const ack = data as HandshakeAck;
          if (handshakeTimeoutRef.current) {
            clearTimeout(handshakeTimeoutRef.current);
            handshakeTimeoutRef.current = null;
          }
          setProtocolVersion(ack.protocol_version);
          setServerVersion(ack.server_version);
          heartbeatIntervalRef.current = ack.heartbeat_interval;
          setConnectionState('connected');
          startHeartbeat(ack.heartbeat_interval);
          console.log('[WS] Handshake complete: v' + ack.protocol_version + ', server ' + ack.server_version + ', heartbeat ' + ack.heartbeat_interval + 's');
          return;
        }

        if (data.type === 'pong') {
          missedPongsRef.current = 0;
          setLastPong(Date.now());
          return;
        }

        messageHandlerRef.current?.(data);
      } catch {
        console.error('[WS] Failed to parse message:', event.data);
      }
    };

    ws.onclose = () => {
      if (!mountedRef.current) return;
      console.log('[WS] Disconnected');
      setConnectionState('disconnected');
      cleanup();
      scheduleReconnect();
    };

    ws.onerror = (err) => {
      console.error('[WS] Error:', err);
    };
  }, [cleanup, startHeartbeat, scheduleReconnect]);

  const send = useCallback((msg: Record<string, unknown>) => {
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      const envelope = { ...msg };
      if (protocolVersion >= 1 && !envelope.id) {
        envelope.id = 'msg-' + (++msgIdRef.current);
      }
      wsRef.current.send(JSON.stringify(envelope));
      return true;
    } else {
      console.warn('[WS] Cannot send - not connected');
      return false;
    }
  }, [protocolVersion]);

  const onMessage = useCallback((handler: (data: Record<string, unknown>) => void) => {
    messageHandlerRef.current = handler;
  }, []);

  useEffect(() => {
    mountedRef.current = true;

    let active = true;
    const init = async () => {
      try {
        const port = await invoke<number>('get_backend_port');
        if (active) connect(port);
      } catch (e) {
        console.error('[WS] Failed to get backend port:', e);
        scheduleReconnect();
      }
    };

    init();

    const unlistenBackendStatus = listen<BackendStatus>('backend-status', (event) => {
      if (event.payload.running) {
        connect(event.payload.port);
      }
    });

    return () => {
      active = false;
      mountedRef.current = false;
      cleanup();
      if (reconnectTimerRef.current) {
        clearTimeout(reconnectTimerRef.current);
        reconnectTimerRef.current = null;
      }
      unlistenBackendStatus.then((fn) => fn());
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return {
    connectionState,
    protocolVersion,
    serverVersion,
    lastPong,
    send,
    onMessage,
  };
}
