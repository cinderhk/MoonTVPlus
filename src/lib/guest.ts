import type { NextRequest } from 'next/server';

export const GUEST_COOKIE = 'moontv-visitor';
const uuid =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const prefix = 'visitor:';

export function guestId(request: NextRequest) {
  const value = request.cookies.get(GUEST_COOKIE)?.value;
  return value && uuid.test(value) ? value : null;
}

export function isGuest(username: string) {
  return (
    username.startsWith(prefix) && uuid.test(username.slice(prefix.length))
  );
}

// Personal data belongs to the signed-in account. Guests keep it locally.
export function requiresAccount(path: string) {
  return /^\/api\/(auth\/(devices|refresh)|change-password|user\/email-settings|notifications|local-settings-sync|telegram\/bind|favorites|playrecords|searchhistory|skipconfigs|danmaku-filter)(\/|$)/.test(path);
}

// Shared library changes, server jobs and management are privileged operations.
export function requiresAdmin(path: string, method: string) {
  return (
    /^\/api\/(admin|offline-download|watch-room-auth|acg\/download|netdisk\/quark\/transfer|openlist\/(correct|delete|refresh|refresh-video|scan-progress))(\/|$)/.test(
      path
    ) ||
    (path.startsWith('/api/movie-requests/') && method !== 'GET')
  );
}

// Keep personal shelves isolated. Cookie-less apps can read content on the very first request.
export function guestViewer(request: NextRequest) {
  const path = request.nextUrl.pathname;
  if (
    requiresAccount(path) ||
    requiresAdmin(path, request.method) ||
    !/^\/api\/(acg|advanced-recommendation|ai|ai-comments|books|cast|detail|emby|live|manga|movie-requests|music|netdisk|openlist|pansou|search|source-detail|source-script|source-search|tmdb|tvbox-bridge|web-live|xiaoya)(\/|$)/.test(
      path
    )
  )
    return null;
  return {
    username: prefix + (guestId(request) || crypto.randomUUID()),
    role: 'user' as const,
  };
}
