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

    return (isOpenLibraryCover && isOpenLibraryArchiveAsset) || isArchiveDeliveryAsset
      ? redirectUrl
      : null;
  } catch {
    return null;
  }
}

export function isImageContentType(contentType: string | null) {
  return Boolean(contentType?.toLowerCase().startsWith('image/'));
}
