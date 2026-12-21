import {
  MAX_REMOTE_IMAGE_BYTES,
  isImageContentType,
  trustedImageRedirectUrl,
  trustedImageUrl,
  legacyImageCandidateUrls,
} from '@/lib/remote-images';
import { rateLimit } from '@/lib/request-guard';

export const maxDuration = 30;

const USER_AGENTS = [
  'TaccuinoDelGiorno/1.0',
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36',
];

async function fetchUpstream(imageUrl: URL, userAgent: string): Promise<Response> {
  let currentUrl = imageUrl;
  for (let redirectCount = 0; redirectCount <= 3; redirectCount += 1) {
    const upstream = await fetch(currentUrl, {
      headers: {
        'User-Agent': userAgent,
        Accept: 'image/avif,image/webp,image/png,image/jpeg,image/*,*/*;q=0.8',
      },
      // Let the CDN cache the streamed response. The Next.js Data Cache rejects
      // source images over 2 MB, which otherwise produces a noisy runtime error.
      cache: 'no-store',
      redirect: 'manual',
      signal: AbortSignal.timeout(10_000),
    });

    if (upstream.status < 300 || upstream.status >= 400) return upstream;
    const redirectUrl = trustedImageRedirectUrl(currentUrl, upstream.headers.get('location'));
    if (!redirectUrl || redirectCount === 3) {
      throw new Error(
        `Unsupported image redirect: ${upstream.status} ${currentUrl.hostname} -> ${
          upstream.headers.get('location') ? new URL(upstream.headers.get('location')!, currentUrl).hostname : 'none'
        }`
      );
    }
    currentUrl = redirectUrl;
  }
  throw new Error('Too many image redirects');
}

export async function GET(request: Request) {
  const limited = rateLimit(request, 'image-proxy', { limit: 120, windowMs: 60_000 });
  if (limited) return limited;

  const { searchParams } = new URL(request.url);
  const rawUrl = searchParams.get('url');

  if (!rawUrl) {
    return new Response('Missing image URL', { status: 400 });
  }

  const imageUrl = trustedImageUrl(rawUrl);
  if (!imageUrl) {
    return new Response('Unsupported image source', { status: 400 });
  }

  let upstream: Response | null = null;
  let lastError: unknown = null;
  for (const candidateUrl of legacyImageCandidateUrls(imageUrl)) {
   for (const userAgent of USER_AGENTS) {
    try {
      upstream = await fetchUpstream(candidateUrl, userAgent);
      if (upstream.ok && upstream.body) break;
      lastError = new Error(`Upstream ${upstream.status} from ${candidateUrl.hostname}`);
      upstream = null;
    } catch (error) {
      lastError = error;
      upstream = null;
    }
   }
   if (upstream?.ok && upstream.body) break;
  }

  if (!upstream?.ok || !upstream.body) {
    console.error('[image-proxy] upstream failed', {
      host: imageUrl.hostname,
      path: imageUrl.pathname,
      error: lastError instanceof Error ? `${lastError.name}: ${lastError.message}` : String(lastError),
      cause:
        lastError instanceof Error && lastError.cause instanceof Error
          ? `${lastError.cause.name}: ${lastError.cause.message}`
          : undefined,
    });
    return new Response('Image unavailable', { status: 502 });
  }

  const contentType = upstream.headers.get('content-type') || 'image/jpeg';
  const contentLength = Number(upstream.headers.get('content-length') || 0);
  if (!isImageContentType(contentType) || contentLength > MAX_REMOTE_IMAGE_BYTES) {
    return new Response('Image exceeds proxy limits', { status: 413 });
  }

  return new Response(upstream.body, {
    headers: {
      'Cache-Control': 'public, max-age=86400, s-maxage=86400',
      'Content-Type': contentType,
    },
  });
}
