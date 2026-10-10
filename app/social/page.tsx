import type { Metadata } from 'next';
import { requireEditorPage } from '@/lib/editor-page-auth';
import { getRomeDateIso } from '@/lib/date-utils';
import { isValidIsoDate } from '@/lib/manual-day';
import SocialClient from './SocialClient';
import { SOCIAL_BOOTSTRAP_SCRIPT } from '@/lib/social/client-bootstrap';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Studio di esportazione | Day Atlas', robots: { index: false, follow: false } };

export default async function SocialPage({ searchParams }: { searchParams: Promise<{ data?: string }> }) {
  const params = await searchParams;
  const date = typeof params.data === 'string' && isValidIsoDate(params.data) ? params.data : getRomeDateIso();
  await requireEditorPage(params.data === date ? `/social?data=${date}` : '/social');
  return <><script dangerouslySetInnerHTML={{ __html: SOCIAL_BOOTSTRAP_SCRIPT }} /><SocialClient initialDate={date} /></>;
}
