import type { NextRequest } from 'next/server';

import { verifyAdminSession } from './admin-session';
import { db } from './db';

// Recheck at the data boundary, including demotions and bans after sign-in.
export async function getAdminSession(request: NextRequest) {
  const session = await verifyAdminSession(request);
  if (!session?.username) return null;
  if (session.role === 'owner') return session;
  const user = await db.getUserInfoV2(session.username);
  return user?.role === 'admin' && !user.banned ? session : null;
}
