/** Next may put the bind address in request.url. HTTP headers retain the host the browser used. */
function requestOrigin(requestUrl: string, headers?: Headers) {
  const url = new URL(requestUrl);
  const forwardedProto = headers?.get('x-forwarded-proto');
  const protocol = forwardedProto == null ? url.protocol : `${forwardedProto.trim().toLowerCase()}:`;
  if (protocol !== 'http:' && protocol !== 'https:') return null;

  const parseHost = (value: string | null | undefined) => {
    if (value == null) return null;
    const host = value.trim();
    // Reject credentials, paths, multiple/ambiguous forwarded values and malformed authorities.
    if (!host || /[\s,/@\\?#]/u.test(host)) throw new Error('Host non valido.');
    return new URL(`${protocol}//${host}`);
  };
  const host = parseHost(headers?.get('host'));
  const forwardedHost = parseHost(headers?.get('x-forwarded-host'));
  // A supplied forwarding header must not override a contradictory actual Host.
  if (host && forwardedHost && host.origin !== forwardedHost.origin) return null;
  return host ?? forwardedHost ?? new URL(`${protocol}//${url.host}`);
}

export function isSameOriginRequest(
  origin: string | null,
  requestUrl: string,
  headers?: Headers,
) {
  if (!origin) return true;

  try {
    const originUrl = new URL(origin);
    const effectiveOrigin = requestOrigin(requestUrl, headers);
    return Boolean(effectiveOrigin
      && !originUrl.username && !originUrl.password
      && originUrl.pathname === '/' && !originUrl.search && !originUrl.hash
      && originUrl.origin === effectiveOrigin.origin);
  } catch {
    return false;
  }
}
