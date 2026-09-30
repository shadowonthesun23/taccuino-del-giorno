export function safeNextPath(value: unknown): string {
  const candidate = Array.isArray(value) ? value[0] : value;
  if (typeof candidate !== 'string' || !candidate.startsWith('/') || candidate.startsWith('//')
    || /[\\\u0000-\u0020\u007f]/u.test(candidate)) return '/editor';
  try {
    const base = 'https://internal.invalid';
    const url = new URL(candidate, base);
    return url.origin === base ? `${url.pathname}${url.search}${url.hash}` : '/editor';
  } catch { return '/editor'; }
}

export const LOGIN_MESSAGES: Record<string, string> = {
  invalid_credentials: 'Email o password non valide.',
  unavailable: 'Impossibile completare l’accesso. Riprova tra poco.',
  not_configured: 'Accesso non configurato.',
  denied: 'Questo account non è autorizzato.',
  no_session: 'Il servizio non ha restituito una sessione. Riprova.',
};
