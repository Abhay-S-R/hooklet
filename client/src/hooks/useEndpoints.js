import { useCallback, useEffect, useState } from 'react';
import { createEndpoint, deleteEndpoint, listEndpoints, renameEndpoint } from '../api/endpoints';
import { useAuth } from '../context/AuthContext';

export function useEndpoints() {
  const { token } = useAuth();
  const [endpoints, setEndpoints] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const refresh = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setError('');
    try {
      setEndpoints(await listEndpoints(token));
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const create = useCallback(
    async (name) => {
      const endpoint = await createEndpoint(token, name);
      setEndpoints((current) => [endpoint, ...current]);
      return endpoint;
    },
    [token],
  );

  const rename = useCallback(
    async (endpointId, name) => {
      const endpoint = await renameEndpoint(token, endpointId, name);
      setEndpoints((current) =>
        current.map((item) =>
          item.id === endpointId ? { ...item, ...endpoint, requestCount: item.requestCount } : item,
        ),
      );
      return endpoint;
    },
    [token],
  );

  const remove = useCallback(
    async (endpointId) => {
      await deleteEndpoint(token, endpointId);
      setEndpoints((current) => current.filter((item) => item.id !== endpointId));
    },
    [token],
  );

  return { endpoints, loading, error, refresh, create, rename, remove };
}
