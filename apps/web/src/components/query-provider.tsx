'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { QueryClient, QueryClientProvider, useQueryClient } from '@tanstack/react-query';
import { API_DATA_CHANGED_EVENT } from '@/lib/crm-api';

function QueryMutationInvalidator() {
  const queryClient = useQueryClient();
  useEffect(() => {
    const invalidate = () => { void queryClient.invalidateQueries(); };
    window.addEventListener(API_DATA_CHANGED_EVENT, invalidate);
    return () => window.removeEventListener(API_DATA_CHANGED_EVENT, invalidate);
  }, [queryClient]);
  return null;
}

export function QueryProvider({ children }: { children: ReactNode }) {
  const [queryClient] = useState(() => new QueryClient({
    defaultOptions: {
      queries: {
        retry: 1,
        refetchOnWindowFocus: true,
        refetchOnReconnect: true,
      },
    },
  }));

  return <QueryClientProvider client={queryClient}><QueryMutationInvalidator />{children}</QueryClientProvider>;
}
