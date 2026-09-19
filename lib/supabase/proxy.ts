import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';
import { getSupabasePublicConfig } from './config';
import { getConfiguredEditorUserId, isConfiguredEditorUser } from '../editor-access';

function isProtectedEditorPath(pathname: string) {
  return (
    pathname === '/editor' ||
    pathname.startsWith('/editor/') ||
    pathname === '/studio' ||
    pathname.startsWith('/studio/')
  );
}

export async function updateSession(request: NextRequest) {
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

  const { data } = await supabase.auth.getClaims();
  const userId = typeof data?.claims?.sub === 'string' ? data.claims.sub : null;
  const protectedEditorPath = isProtectedEditorPath(request.nextUrl.pathname);
  const authorizedEditor = isConfiguredEditorUser(userId);

  if (protectedEditorPath && process.env.VERCEL_ENV === 'preview') {
    console.info('[editor-auth]', {
      path: request.nextUrl.pathname,
      hasSessionUser: Boolean(userId),
      hasConfiguredEditorUserId: Boolean(getConfiguredEditorUserId()),
      authorizedEditor,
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
