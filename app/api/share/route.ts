import { handleShareImageRequest } from '@/lib/share/service.server';

export const runtime = 'nodejs';
export const maxDuration = 60;

export const POST = handleShareImageRequest;
