/** @jest-environment node */

import { createHmac, webcrypto } from 'crypto';
import { NextRequest } from 'next/server';

import { middleware } from '@/middleware';

import { getAdminSession } from './admin-auth';
import { getAuthInfoFromCookie } from './auth';
import { db } from './db';
import { GUEST_COOKIE, isGuest } from './guest';
import { TOKEN_CONFIG } from './token-config';

// Jest 27's node environment lacks the fetch globals required by next/server.
jest.mock('next/server', () => {
  const { Request, Response, Headers } = jest.requireActual('node-fetch');
  Response.json = (body: unknown, init?: ResponseInit) =>
    new Response(JSON.stringify(body), init);
  Object.assign(globalThis, { Request, Response, Headers });
  return jest.requireActual('next/server');
});

jest.mock('./db', () => ({ db: { getUserInfoV2: jest.fn() } }));

const secret = 'test-admin-password';
const originalEnv = process.env;
const user = db.getUserInfoV2 as jest.Mock;
const originalCrypto = Object.getOwnPropertyDescriptor(globalThis, 'crypto');

beforeAll(() => {
  Object.defineProperty(globalThis, 'crypto', {
    configurable: true,
    value: webcrypto,
  });
  process.env = {
    ...originalEnv,
    USERNAME: 'owner',
    PASSWORD: secret,
    NEXT_PUBLIC_STORAGE_TYPE: 'redis',
  };
});

afterAll(() => {
  process.env = originalEnv;
  if (originalCrypto)
    Object.defineProperty(globalThis, 'crypto', originalCrypto);
  else Reflect.deleteProperty(globalThis, 'crypto');
});

function session(role: string, username: string, timestamp = Date.now()) {
  const data = { username, role, timestamp };
  return {
    ...data,
    signature: createHmac('sha256', secret)
      .update(JSON.stringify(data))
      .digest('hex'),
    tokenId: 'device',
    refreshToken: 'refresh',
    refreshExpires: Date.now() + TOKEN_CONFIG.REFRESH_TOKEN_AGE,
  };
}

function request(path: string, auth?: object, method = 'GET') {
  const headers = new Headers();
  if (auth)
    headers.set('cookie', 'auth=' + encodeURIComponent(JSON.stringify(auth)));
  return new NextRequest('http://localhost' + path, { headers, method });
}

test('visitors can open pages and use app search without credentials', async () => {
  for (const path of [
    '/',
    '/search',
    '/play',
    '/api/search/resources',
    '/api/detail',
  ]) {
    expect((await middleware(request(path))).status).toBe(200);
  }
  expect(
    isGuest(getAuthInfoFromCookie(request('/api/search'))?.username || '')
  ).toBe(true);
  expect(getAuthInfoFromCookie(request('/api/favorites'))).toBeNull();
});

test('visitor shelves are isolated from other browsers and account names', async () => {
  const a = request('/api/music/playlists');
  const b = request('/api/music/playlists');
  const first = await middleware(a);
  await middleware(b);
  const id = first.cookies.get(GUEST_COOKIE)?.value;
  expect(id).toBeDefined();
  expect(getAuthInfoFromCookie(a)?.username).toBe('visitor:' + id);
  expect(getAuthInfoFromCookie(b)?.username).not.toBe('visitor:' + id);
  a.cookies.set(GUEST_COOKIE, 'owner');
  expect(getAuthInfoFromCookie(a)?.username).not.toBe('owner');
});

test('only management prompts for sign-in, guest mutations stay blocked', async () => {
  expect((await middleware(request('/admin'))).headers.get('location')).toBe(
    'http://localhost/login'
  );
  for (const path of [
    '/api/admin/site',
    '/api/admin/reset',
    '/api/openlist/delete',
    '/api/movie-requests/1',
  ]) {
    const req = request(path, undefined, 'POST');
    expect(getAuthInfoFromCookie(req)).toBeNull();
    expect((await middleware(req)).status).toBe(401);
  }
});

test('invalid, ordinary or expired sessions cannot modify configuration', async () => {
  for (const auth of [
    session('user', 'viewer'),
    { ...session('user', 'viewer'), role: 'admin' },
    session('owner', 'viewer'),
    session('owner', 'owner', Date.now() - TOKEN_CONFIG.ACCESS_TOKEN_AGE),
  ]) {
    const req = request('/api/admin/site', auth, 'POST');
    expect(await getAdminSession(req)).toBeNull();
    expect((await middleware(req)).status).toBe(401);
    expect((await middleware(request('/search', auth))).status).toBe(200);
  }
});

test('admin handlers recheck current role and bans even with a signed cookie', async () => {
  const path = '/api/admin/site';
  const req = request(path, session('admin', 'alice'), 'POST');
  user
    .mockResolvedValueOnce({ role: 'admin' })
    .mockResolvedValueOnce({ role: 'user' })
    .mockResolvedValueOnce({ role: 'admin', banned: true });
  expect(await getAdminSession(req)).toMatchObject({ username: 'alice' });
  expect(await getAdminSession(req)).toBeNull();
  expect(await getAdminSession(req)).toBeNull();
  expect(
    await getAdminSession(request(path, session('owner', 'owner')))
  ).toMatchObject({ role: 'owner' });
});

test('a stale login is discarded on public pages without redirecting', async () => {
  const req = request('/play', session('user', 'previous-user'));
  const response = await middleware(req);
  expect(response.status).toBe(200);
  expect(req.cookies.has('auth')).toBe(false);
  expect(response.cookies.get('auth')?.value).toBe('');
});

test('local mode allows public browsing without an admin password', async () => {
  const saved = process.env;
  try {
    process.env = { ...saved, NEXT_PUBLIC_STORAGE_TYPE: 'localstorage' };
    const req = request('/api/admin/site', session('owner', 'owner'));
    expect(await getAdminSession(req)).toMatchObject({ role: 'owner' });
    delete process.env.PASSWORD;
    expect(await getAdminSession(req)).toBeNull();
    expect((await middleware(request('/'))).status).toBe(200);
    expect((await middleware(request('/api/admin/site'))).status).toBe(401);
  } finally {
    process.env = saved;
  }
});
