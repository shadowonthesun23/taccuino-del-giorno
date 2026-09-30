import 'server-only';

import { createServerClient } from '@supabase/ssr';
import type { NextRequest, NextResponse } from 'next/server';
import { getSupabasePublicConfig } from './config';

/** Login can write cookies: unlike the Server Component helper, write failures must propagate. */
export function createLoginClient(request: NextRequest, response: NextResponse) {
  const { url, key } = getSupabasePublicConfig();
  return createServerClient(url, key, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll(cookiesToSet, headers) {
        cookiesToSet.forEach(({ name, value, options }) => {
          request.cookies.set(name, value);
          response.cookies.set(name, value, options);
        });
        Object.entries(headers).forEach(([name, value]) => response.headers.set(name, value));
      },
    },
    cookieOptions: { sameSite: 'lax', secure: process.env.NODE_ENV === 'production' },
  });
}
