import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';
import { getSupabasePublicConfig } from './config';
import { isConfiguredEditorUser, isProtectedEditorPath } from '../editor-access';

export async function updateSession(request: NextRequest) {
  const incomingCookieNames = request.cookies.getAll().map(({ name }) => name)
    .filter((name) => /^sb-.*-auth-token(?:\.\d+)?$/u.test(name));
  let supabaseResponse = NextResponse.next({ request });
  const { url, key } = getSupabasePublicConfig();

  const supabase = createServerClient(url, key, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet, headers) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        supabaseResponse = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) => {
          supabaseResponse.cookies.set(name, value, options);
        });
        Object.entries(headers).forEach(([name, value]) => {
          supabaseResponse.headers.set(name, value);
        });
      },
    },
    cookieOptions: {
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
    },
  });

  const { data, error } = await supabase.auth.getClaims();
  const userId = typeof data?.claims?.sub === 'string' ? data.claims.sub : null;
  const protectedEditorPath = isProtectedEditorPath(request.nextUrl.pathname);
  const authorizedEditor = isConfiguredEditorUser(userId);

  if (protectedEditorPath) {
    console.info('[auth/proxy]', {
      cookieNames: incomingCookieNames,
      claimsSuccess: !error, subPresent: Boolean(userId), editorMatch: authorizedEditor,
    });
  }

  if (protectedEditorPath && !authorizedEditor) {
    const loginUrl = new URL('/login', request.url);
    loginUrl.searchParams.set(
      'next',
      `${request.nextUrl.pathname}${request.nextUrl.search}`,
    );

    const redirectResponse = NextResponse.redirect(loginUrl);
    supabaseResponse.cookies.getAll().forEach((cookie) => {
      redirectResponse.cookies.set(cookie);
    });
    for (const header of ['cache-control', 'expires', 'pragma']) {
      const value = supabaseResponse.headers.get(header);
      if (value) redirectResponse.headers.set(header, value);
    }

    return redirectResponse;
  }

  return supabaseResponse;
}
