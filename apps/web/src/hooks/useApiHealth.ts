import { useEffect, useState } from 'react';
import { getJson } from '@/lib/api';

export type ApiHealth = 'checking' | 'ok' | 'down';

export function useApiHealth(): ApiHealth {
  const [state, setState] = useState<ApiHealth>('checking');
  useEffect(() => {
    let alive = true;
    getJson<{ status: string }>('/api/health')
      .then((r) => alive && setState(r.status === 'ok' ? 'ok' : 'down'))
      .catch(() => alive && setState('down'));
    return () => {
      alive = false;
    };
  }, []);
  return state;
}
