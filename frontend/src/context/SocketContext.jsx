import React, { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { io } from 'socket.io-client';
import { getApiBaseUrl } from '../lib/api.js';
import { useAuth } from './AuthContext.jsx';

const SocketContext = createContext({ socket: null, connected: false });

export function SocketProvider({ children }) {
  const { token, activeFarmId } = useAuth();
  const [connected, setConnected] = useState(false);
  const [socket, setSocket] = useState(null);
  const activeFarmRef = useRef(activeFarmId);
  activeFarmRef.current = activeFarmId;

  useEffect(() => {
    if (!token) {
      setConnected(false);
      setSocket(null);
      return undefined;
    }

    const baseUrl = getApiBaseUrl() || window.location.origin;
    const client = io(baseUrl, {
      auth: { token },
      withCredentials: true,
      transports: ['websocket', 'polling']
    });

    client.on('connect', () => {
      setConnected(true);
      if (activeFarmRef.current) {
        client.emit('subscribe:farm', { farmId: activeFarmRef.current });
      }
    });

    client.on('disconnect', () => {
      setConnected(false);
    });

    setSocket(client);

    return () => {
      client.disconnect();
      setConnected(false);
    };
  }, [token]);

  useEffect(() => {
    if (socket && connected && activeFarmId) {
      socket.emit('subscribe:farm', { farmId: activeFarmId });
    }
  }, [socket, connected, activeFarmId]);

  const value = useMemo(() => ({ socket, connected }), [socket, connected]);

  return <SocketContext.Provider value={value}>{children}</SocketContext.Provider>;
}

export function useSocket() {
  return useContext(SocketContext);
}

export function useFarmSocketEvent(eventName, handler) {
  const { socket } = useSocket();
  const savedHandler = useRef(handler);
  savedHandler.current = handler;

  useEffect(() => {
    if (!socket) return undefined;
    const listener = (payload) => savedHandler.current?.(payload);
    socket.on(eventName, listener);
    return () => {
      socket.off(eventName, listener);
    };
  }, [socket, eventName]);
}
