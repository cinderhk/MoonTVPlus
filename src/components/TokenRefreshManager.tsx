'use client';

import { useEffect } from 'react';

import { clearAuthCookie, getAuthInfoFromBrowserCookie } from '@/lib/auth';
import { TOKEN_CONFIG } from '@/lib/token-config';

// Only administrator sessions have refresh tokens. A public page must never
// redirect to sign-in because a content request or an old session returned 401.
export function TokenRefreshManager() {
  useEffect(() => {
    if (!getAuthInfoFromBrowserCookie()?.refreshToken) return;
    const originalFetch = window.fetch;
    let refreshing: Promise<boolean> | undefined;
    const renew = () => {
      if (!refreshing) {
        refreshing = originalFetch('/api/auth/refresh', { method: 'POST' })
          .then((response) => {
            if (response.status === 401 || response.status === 403) {
              clearAuthCookie();
              if (window.location.pathname === '/admin')
                window.location.replace('/login');
              else window.location.reload();
            }
            return response.ok;
          })
          .catch(() => false)
          .finally(() => {
            refreshing = undefined;
          });
      }
      return refreshing;
    };

    window.fetch = async (input, init) => {
      const url = new URL(
        input instanceof Request ? input.url : String(input),
        window.location.href
      );
      if (
        url.origin !== location.origin ||
        !url.pathname.startsWith('/api/') ||
        ['/api/auth/refresh', '/api/login', '/api/logout'].includes(
          url.pathname
        )
      ) {
        return originalFetch(input, init);
      }
      const session = getAuthInfoFromBrowserCookie();
      if (
        session?.timestamp &&
        session.refreshToken &&
        Date.now() - session.timestamp >=
          TOKEN_CONFIG.ACCESS_TOKEN_AGE - TOKEN_CONFIG.RENEWAL_THRESHOLD
      ) {
        await renew();
      }
      return originalFetch(input, init);
    };
    return () => {
      window.fetch = originalFetch;
    };
  }, []);
  return null;
}
