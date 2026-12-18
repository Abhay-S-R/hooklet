import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { deleteRequest, getRequest, listRequests, clearRequests } from '../api/requests';
import { useAuth } from '../context/AuthContext';
import { useSocket } from './useSocket';

function mergeUnique(first, second) {
  const seen = new Set();
  return [...first, ...second].filter((item) => {
    if (seen.has(item.id)) return false;
    seen.add(item.id);
    return true;
  });
}

export function useEndpointRequests(endpointId, filters) {
  const { token } = useAuth();
  const [requests, setRequests] = useState([]);
  const [selectedRequest, setSelectedRequest] = useState(null);
  const [nextCursor, setNextCursor] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState('');
  const [detailError, setDetailError] = useState('');
  const [newCount, setNewCount] = useState(0);
  const [endpointDeleted, setEndpointDeleted] = useState(false);
  const filterKey = useMemo(() => JSON.stringify(filters), [filters]);
  const filtersRef = useRef(filters);
  filtersRef.current = filters;

  const refresh = useCallback(
    async ({ merge = false } = {}) => {
      if (!token || !endpointId) return;
      try {
        const result = await listRequests(token, endpointId, filtersRef.current);
        setRequests((current) => (merge ? mergeUnique(result.requests, current) : result.requests));
        setNextCursor(result.nextCursor);
        setNewCount(0);
        setError('');
      } catch (requestError) {
        setError(requestError.message);
      } finally {
        setLoading(false);
      }
    },
    [token, endpointId],
  );

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    setSelectedRequest(null);
    setRequests([]);
    setNewCount(0);
    listRequests(token, endpointId, JSON.parse(filterKey))
      .then((result) => {
        if (!active) return;
        setRequests(result.requests);
        setNextCursor(result.nextCursor);
      })
      .catch((requestError) => {
        if (active) setError(requestError.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [token, endpointId, filterKey]);

  const loadMore = useCallback(async () => {
    if (!nextCursor || loadingMore) return;
    setLoadingMore(true);
    try {
      const result = await listRequests(token, endpointId, filtersRef.current, nextCursor);
      setRequests((current) => mergeUnique(current, result.requests));
      setNextCursor(result.nextCursor);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setLoadingMore(false);
    }
  }, [token, endpointId, nextCursor, loadingMore]);

  const selectRequest = useCallback(
    async (requestId) => {
      setDetailError('');
      try {
        setSelectedRequest(await getRequest(token, endpointId, requestId));
      } catch (requestError) {
        setDetailError(requestError.message);
      }
    },
    [token, endpointId],
  );

  const onNew = useCallback((request) => {
    const currentFilters = filtersRef.current;
    const filtering = Boolean(
      currentFilters.methods?.length ||
        currentFilters.from ||
        currentFilters.to ||
        currentFilters.q?.trim(),
    );
    if (filtering) {
      setNewCount((count) => count + 1);
      return;
    }
    setRequests((current) => mergeUnique([request], current));
  }, []);

  const onDeleted = useCallback(({ requestId }) => {
    setRequests((current) => current.filter((item) => item.id !== requestId));
    setSelectedRequest((current) => (current?.id === requestId ? null : current));
  }, []);

  const onCleared = useCallback(() => {
    setRequests([]);
    setSelectedRequest(null);
    setNextCursor(null);
    setNewCount(0);
  }, []);

  const onEndpointDeleted = useCallback(() => setEndpointDeleted(true), []);
  const { connectionState } = useSocket({
    token,
    endpointId,
    onNew,
    onDeleted,
    onCleared,
    onEndpointDeleted,
    onReconnect: () => refresh({ merge: true }),
  });

  const removeRequest = useCallback(
    async (requestId) => {
      await deleteRequest(token, endpointId, requestId);
      setRequests((current) => current.filter((item) => item.id !== requestId));
      setSelectedRequest((current) => (current?.id === requestId ? null : current));
    },
    [token, endpointId],
  );

  const clear = useCallback(async () => {
    await clearRequests(token, endpointId);
    onCleared();
  }, [token, endpointId, onCleared]);

  return {
    requests,
    selectedRequest,
    nextCursor,
    loadMore,
    refresh,
    selectRequest,
    removeRequest,
    clear,
    loading,
    loadingMore,
    error,
    detailError,
    newCount,
    connectionState,
    endpointDeleted,
  };
}
