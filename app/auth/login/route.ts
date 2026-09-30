import { NextResponse, type NextRequest } from 'next/server';
import { getConfiguredEditorUserId, isConfiguredEditorUser } from '@/lib/editor-access';
import { isSameOriginRequest } from '@/lib/editor-origin';
import { safeNextPath } from '@/lib/login';
import { createLoginClient } from '@/lib/supabase/login';

export async function POST(request: NextRequest): Promise<NextResponse> {
  if (!request.headers.get('origin') || !isSameOriginRequest(request.headers.get('origin'), request.url, request.headers)) {
    return new NextResponse('Richiesta non consentita.', { status: 403 });
  }
  const form = await request.formData().catch(() => null);
  const nextPath = safeNextPath(form?.get('next'));
  // Relative Location retains the browser's actual host, including LAN access behind Next's bind URL.
  const response = new NextResponse(null, { status: 303, headers: { Location: nextPath, 'Cache-Control': 'private, no-store' } });
  const fail = (code: string) => {
    response.headers.set('Location', `/login?${new URLSearchParams({ next: nextPath, error: code })}`);
    return response;
  };
  if (!getConfiguredEditorUserId()) return fail('not_configured');
  const email = form?.get('email');
  const password = form?.get('password');
  if (typeof email !== 'string' || !email.trim() || typeof password !== 'string' || !password) return fail('invalid_credentials');
  try {
    const supabase = createLoginClient(request, response);
    const { data, error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    const authorized = isConfiguredEditorUser(data.user?.id);
    console.info('[auth/login]', {
      signInSuccess: !error, sessionPresent: Boolean(data.session), editorMatch: authorized,
      cookieNames: response.cookies.getAll().map(({ name }) => name),
    });
    if (error) return fail(error.status === 400 || error.code === 'invalid_credentials' ? 'invalid_credentials' : 'unavailable');
    if (!data.session) return fail('no_session');
    if (!authorized) {
      await supabase.auth.signOut({ scope: 'local' });
      return fail('denied');
    }
    console.info('[auth/login] redirect', { success: true, toSocial: nextPath.split('?')[0] === '/social' });
    return response;
  } catch {
    console.warn('[auth/login]', { success: false, cookieNames: response.cookies.getAll().map(({ name }) => name) });
    return fail('unavailable');
  }
}
