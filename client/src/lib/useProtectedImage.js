import { useEffect, useState } from 'react';
import { apiBlob } from '@/lib/api';

/**
 * Fetches a private image with the access token and returns an object URL for <img src>.
 * The URL only exists in this tab and is released when the component unmounts.
 */
export function useProtectedImage(path, enabled = true) {
  const [state, setState] = useState({ url: null, error: null, loading: false });
  useEffect(() => {
    if (!path || !enabled) return undefined;
    let url = null;
    let active = true;
    setState({ url: null, error: null, loading: true });
    apiBlob(path)
      .then((blob) => {
        if (!active) return;
        url = URL.createObjectURL(blob);
        setState({ url, error: null, loading: false });
      })
      .catch((err) => active && setState({ url: null, error: err.message, loading: false }));
    return () => {
      active = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [path, enabled]);
  return state;
}
