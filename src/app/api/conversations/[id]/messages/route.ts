import { api } from '@/server/http.ts';
import { handleChat } from '@/server/chat.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

export const POST = api<{ id: string }>(handleChat);
