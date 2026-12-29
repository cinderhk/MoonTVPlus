import { NextResponse } from 'next/server';

import { getTelegramConfig, getTelegramConfigProblems } from '@/lib/telegram';

export const runtime = 'nodejs';

export async function GET() {
  const config = await getTelegramConfig();
  const bindingProblems = getTelegramConfigProblems(config, 'binding');
  return NextResponse.json({
    enabled: config.enabled && Boolean(config.botToken),
    botUsername: config.botUsername.replace(/^@/, ''),
    bindingEnabled: bindingProblems.length === 0,
    notificationsEnabled: config.notificationsEnabled,
    problems: bindingProblems,
  });
}
