import { NextRequest, NextResponse } from 'next/server';

import { verifyAdminSession } from '@/lib/admin-session';
import { GUEST_COOKIE, guestId, requiresAdmin } from '@/lib/guest';

export async function middleware(request: NextRequest) {
  const path = request.nextUrl.pathname;
  const adminPage = path === '/admin' || path.startsWith('/admin/');
  const adminOnly = requiresAdmin(path, request.method);
  const session = await verifyAdminSession(
    request,
    path === '/api/auth/refresh' || adminPage
  );
  if (session) return NextResponse.next();

  if (adminPage) {
    return NextResponse.redirect(new URL('/login', request.url));
  }
  if (adminOnly) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  // A stale session should never lock a viewer out or reach a handler as an administrator.
  const isPage = !path.startsWith('/api/') && !path.includes('.');
  const hasAuth = request.cookies.has('auth');
  const needsGuestId =
    !guestId(request) &&
    (isPage || /^\/api\/(books|manga|music|movie-requests)(\/|$)/.test(path));
  if (!hasAuth && !request.headers.has('authorization') && !needsGuestId)
    return NextResponse.next();

  const headers = new Headers(request.headers);
  headers.delete('authorization');
  if (hasAuth) {
    request.cookies.delete('auth');
    headers.set('cookie', request.cookies.toString());
  }
  const id = needsGuestId ? crypto.randomUUID() : undefined;
  if (id) {
    request.cookies.set(GUEST_COOKIE, id);
    headers.set('cookie', request.cookies.toString());
  }
  const response = NextResponse.next({ request: { headers } });
  if (id) {
    response.cookies.set(GUEST_COOKIE, id, {
      path: '/',
      httpOnly: true,
      sameSite: 'lax',
      maxAge: 365 * 86400,
      secure: request.nextUrl.protocol === 'https:',
    });
  }
  if (hasAuth && isPage) response.cookies.delete('auth');
  return response;
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|icons/|assets/|logo.png|manifest.json|robots.txt).*)',
  ],
};
