const TRUSTED_IMAGE_HOST_SUFFIXES = [
  'qpfgsfnfyyegeplkdacr.supabase.co',
  'xvbydgrauyntuqzrbnhs.supabase.co',
  'artic.edu',
  'clevelandart.org',
  'metmuseum.org',
  'nasa.gov',
  'bcbits.com',
  'santacaterinabg.it',
  'vimeocdn.com',
  'wikimedia.org',
  'wikipedia.org',
  'youtube.com',
  'ytimg.com',
  'mzstatic.com',
  'dzcdn.net',
  'e-codices.ch',
  'openlibrary.org',
  'books.google.com',
  'googleusercontent.com',
  'si.edu',
];

export const MAX_REMOTE_IMAGE_BYTES = 10 * 1024 * 1024;

export function trustedImageUrl(value: string): URL | null {
  try {
    const url = new URL(value);
    const hostname = url.hostname.toLowerCase();
    const isTrustedHost = TRUSTED_IMAGE_HOST_SUFFIXES.some(
      (suffix) => hostname === suffix || hostname.endsWith(`.${suffix}`)
    );

    if (url.protocol !== 'https:' || url.username || url.password || !isTrustedHost) {
      return null;
    }

    return url;
  } catch {
    return null;
  }
}

export function trustedImageRedirectUrl(currentUrl: URL, location: string | null) {
  if (!location) return null;

  try {
    const redirectUrl = new URL(location, currentUrl);
    const ordinarilyTrusted = trustedImageUrl(redirectUrl.toString());
    if (ordinarilyTrusted) return ordinarilyTrusted;

    const isOpenLibraryCover = currentUrl.hostname === 'covers.openlibrary.org';
    const isOpenLibraryArchiveAsset = redirectUrl.protocol === 'https:'
      && !redirectUrl.username
      && !redirectUrl.password
      && redirectUrl.hostname === 'archive.org'
      && redirectUrl.pathname.startsWith('/download/');
    const isArchiveDeliveryAsset = currentUrl.hostname === 'archive.org'
      && currentUrl.pathname.startsWith('/download/')
      && redirectUrl.protocol === 'https:'
      && !redirectUrl.username
      && !redirectUrl.password
      && redirectUrl.hostname.endsWith('.us.archive.org')
      && redirectUrl.pathname === '/view_archive.php';
    // Supabase Storage may redirect a public object from the project gateway
    // (<ref>.supabase.co) to the direct storage host (<ref>.storage.supabase.co).
    // Allow only the same project ref and only storage paths.
    const supabaseRef = currentUrl.hostname.endsWith('.supabase.co')
      ? currentUrl.hostname.slice(0, -'.supabase.co'.length)
      : null;
    const isSupabaseStorageRedirect = Boolean(supabaseRef)
      && !supabaseRef!.includes('.')
      && redirectUrl.protocol === 'https:'
      && !redirectUrl.username
      && !redirectUrl.password
      && redirectUrl.hostname === `${supabaseRef}.storage.supabase.co`
      && redirectUrl.pathname.startsWith('/storage/v1/');

    return (isOpenLibraryCover && isOpenLibraryArchiveAsset)
      || isArchiveDeliveryAsset
      || isSupabaseStorageRedirect
      ? redirectUrl
      : null;
  } catch {
    return null;
  }
}

// The xvbydgrauyntuqzrbnhs Supabase project no longer resolves in DNS
// (getaddrinfo ENOTFOUND from Vercel, 21 Dec 2026), but some clients still
// hold artwork URLs pointing at it. Rewrite known files to their current
// equivalents on the live Day Atlas project; unknown files fall back to the
// same storage path on the live project.
const LEGACY_ARTWORK_REWRITES: Record<string, string> = {
  '/storage/v1/object/public/artwork-images/winter-deluge-poussin.webp':
    'https://qpfgsfnfyyegeplkdacr.supabase.co/storage/v1/object/public/seasonal-artwork/seasonal/seasonal-505ab005-62c1-588f-baf9-c9e928b15b62/poussin-hiver-deluge-originale-9e4bc20a.webp',
};

export function legacyImageCandidateUrls(url: URL): URL[] {
  if (url.hostname !== 'xvbydgrauyntuqzrbnhs.supabase.co') return [url];
  const candidates: URL[] = [];
  const mapped = LEGACY_ARTWORK_REWRITES[url.pathname];
  if (mapped) candidates.push(new URL(mapped));
  const samePath = new URL(url.toString());
  samePath.hostname = 'qpfgsfnfyyegeplkdacr.supabase.co';
  candidates.push(samePath);
  return candidates;
}

export function isImageContentType(contentType: string | null) {
  return Boolean(contentType?.toLowerCase().startsWith('image/'));
}
