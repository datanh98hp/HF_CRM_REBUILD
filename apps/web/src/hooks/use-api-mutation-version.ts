'use client';

import { useEffect, useRef, useState } from 'react';
import { API_DATA_CHANGED_EVENT } from '@/lib/crm-api';

/** Version that changes after any successful write API request in this browser tab. */
export function useApiMutationVersion(pathPrefixes?: string[]) {
  const [version, setVersion] = useState(0);
  const prefixesRef = useRef(pathPrefixes);

  useEffect(() => {
    prefixesRef.current = pathPrefixes;
  }, [pathPrefixes]);

  useEffect(() => {
    const handleDataChanged = (event: Event) => {
      const detail = (event as CustomEvent<{ path?: string }>).detail;
      const prefixes = prefixesRef.current;
      if (prefixes?.length && !prefixes.some((prefix) => detail?.path?.startsWith(prefix))) return;
      setVersion((current) => current + 1);
    };
    window.addEventListener(API_DATA_CHANGED_EVENT, handleDataChanged);
    return () => window.removeEventListener(API_DATA_CHANGED_EVENT, handleDataChanged);
  }, []);

  return version;
}
