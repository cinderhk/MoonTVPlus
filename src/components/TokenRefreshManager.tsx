'use client';

import { useEffect } from 'react';

import { clearAuthCookie, getAuthInfoFromBrowserCookie } from '@/lib/auth';
import { TOKEN_CONFIG } from '@/lib/token-config';

// Signed-in viewers and administrators renew their own sessions.
// Visitors can keep browsing without a login redirect.
export function TokenRefreshManager() {
  useEffect(() => {
    const initial = getAuthInfoFromBrowserCookie();
    if (!initial?.refreshToken) return;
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

    const needsRenewal = (timestamp?: number) =>
      timestamp !== undefined &&
      Date.now() - timestamp >=
        TOKEN_CONFIG.ACCESS_TOKEN_AGE - TOKEN_CONFIG.RENEWAL_THRESHOLD;

    if (needsRenewal(initial.timestamp)) void renew();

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
      if (session?.refreshToken && needsRenewal(session.timestamp)) {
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
