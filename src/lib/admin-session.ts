import type { NextRequest } from 'next/server';

import { getSessionFromRequest } from './auth';
import { TOKEN_CONFIG } from './token-config';

// Verify the signed account first. Management access is a separate decision.
export async function verifySession(
  request: NextRequest,
  allowExpiredAccess = false
) {
  const session = getSessionFromRequest(request);
  const secret = process.env.PASSWORD;
  if (!secret || !session?.username || typeof session.username !== 'string')
    return null;
  const { username, role, timestamp, signature } = session;
  if (role !== 'owner' && role !== 'admin' && role !== 'user') return null;
  const local =
    (process.env.NEXT_PUBLIC_STORAGE_TYPE || 'localstorage') === 'localstorage';
  const owner = process.env.USERNAME || (local ? 'default' : undefined);
  if ((role === 'owner') !== (username === owner)) return null;
  if (
    typeof timestamp !== 'number' ||
    !Number.isFinite(timestamp) ||
    typeof signature !== 'string' ||
    !/^[a-f0-9]{64}$/.test(signature)
  )
    return null;

  const age = Date.now() - timestamp;
  if (age < 0 || age >= TOKEN_CONFIG.REFRESH_TOKEN_AGE) return null;
  if (local) {
    if (role !== 'owner') return null;
  } else {
    if (
      typeof session.tokenId !== 'string' ||
      !session.tokenId ||
      typeof session.refreshToken !== 'string' ||
      !session.refreshToken ||
      typeof session.refreshExpires !== 'number' ||
      !Number.isFinite(session.refreshExpires) ||
      Date.now() >= session.refreshExpires ||
      (!allowExpiredAccess && age >= TOKEN_CONFIG.ACCESS_TOKEN_AGE)
    )
      return null;
  }
  return (await verifySignature(username, role, timestamp, signature, secret))
    ? session
    : null;
}

export function hasAdminRole(role: unknown) {
  return role === 'owner' || role === 'admin';
}

// 验证签名
async function verifySignature(
  username: string,
  role: string,
  timestamp: number,
  signature: string,
  secret: string
): Promise<boolean> {
  const encoder = new TextEncoder();
  const keyData = encoder.encode(secret);

  // 构造与生成签名时相同的数据结构
  const dataToSign = JSON.stringify({
    username,
    role,
    timestamp,
  });
  const messageData = encoder.encode(dataToSign);

  try {
    // 导入密钥
    const key = await crypto.subtle.importKey(
      'raw',
      keyData,
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['verify']
    );

    // 将十六进制字符串转换为Uint8Array
    const signatureBuffer = new Uint8Array(
      signature.match(/.{1,2}/g)?.map((byte) => parseInt(byte, 16)) || []
    );

    // 验证签名
    return await crypto.subtle.verify(
      'HMAC',
      key,
      signatureBuffer,
      messageData
    );
  } catch {
    return false;
  }
}
