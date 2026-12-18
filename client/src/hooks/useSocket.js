import { useEffect, useRef, useState } from 'react';
import { io } from 'socket.io-client';

export function useSocket({
  token,
  endpointId,
  onNew,
  onDeleted,
  onCleared,
  onEndpointDeleted,
  onReconnect,
}) {
  const [connectionState, setConnectionState] = useState('connecting');
  const callbacks = useRef({ onNew, onDeleted, onCleared, onEndpointDeleted, onReconnect });
  callbacks.current = { onNew, onDeleted, onCleared, onEndpointDeleted, onReconnect };

  useEffect(() => {
    if (!token || !endpointId) {
      setConnectionState('disconnected');
      return undefined;
    }

    let hasConnected = false;
    const socket = io({ auth: { token }, autoConnect: false, reconnection: true });
    setConnectionState('connecting');

    socket.on('connect', () => {
      setConnectionState('connected');
      socket.emit('endpoint:join', endpointId, (result) => {
        if (result?.ok) {
          if (hasConnected) callbacks.current.onReconnect?.();
          hasConnected = true;
        }
      });
    });
    socket.on('disconnect', () => setConnectionState('reconnecting'));
    socket.on('connect_error', () => setConnectionState('reconnecting'));
    socket.on('request:new', (request) => callbacks.current.onNew?.(request));
    socket.on('request:deleted', (event) => callbacks.current.onDeleted?.(event));
    socket.on('request:cleared', (event) => callbacks.current.onCleared?.(event));
    socket.on('endpoint:deleted', (event) => callbacks.current.onEndpointDeleted?.(event));
    socket.connect();

    return () => {
      socket.emit('endpoint:leave', endpointId);
      socket.disconnect();
    };
  }, [token, endpointId]);

  return { connectionState };
}
