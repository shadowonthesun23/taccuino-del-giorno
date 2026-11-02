import { NextResponse } from 'next/server';
import { getEditorAuthorization } from '@/lib/editor-auth';

const NOTION_VERSION = '2026-03-11';
const PAGE_SIZE = 50;

type NotionRecord = Record<string, unknown>;
type NotionFilter = Record<string, unknown>;

function record(value: unknown): NotionRecord {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as NotionRecord : {};
}

function textFromProperty(properties: NotionRecord, name: string, key: 'title' | 'rich_text') {
  const property = record(properties[name]);
  const parts = property[key];
  if (!Array.isArray(parts)) return '';
  return parts.map(part => {
    const item = record(part);
    if (typeof item.plain_text === 'string') return item.plain_text;
    return typeof record(item.text).content === 'string' ? record(item.text).content as string : '';
  }).join('');
}

function normalizePage(value: unknown) {
  const page = record(value);
  const properties = record(page.properties);
  const authorProperty = record(properties.Autore);
  const selectAuthor = record(authorProperty.select).name;
  const dateProperty = record(record(properties.Data).date).start;
  const tags = record(properties.Tag).multi_select;
  const favorite = record(properties.Preferito).checkbox === true;
  return {
    id: typeof page.id === 'string' ? page.id : '',
    url: typeof page.url === 'string' ? page.url : '',
    title: textFromProperty(properties, 'Titolo', 'title'),
    author: typeof selectAuthor === 'string' ? selectAuthor : '',
    quote: textFromProperty(properties, 'Citazione', 'rich_text'),
    source: textFromProperty(properties, 'Fonte', 'rich_text'),
    date: typeof dateProperty === 'string' ? dateProperty : '',
    favorite,
    tags: Array.isArray(tags) ? tags.map(tag => record(tag).name).filter((tag): tag is string => typeof tag === 'string') : [],
  };
}

function errorResponse(message: string, status: number) {
  return NextResponse.json({ error: message }, { status, headers: { 'Cache-Control': 'no-store' } });
}

export async function GET(request: Request) {
  const authorization = await getEditorAuthorization(request);
  if (!authorization.ok) return errorResponse(authorization.message, authorization.status);

  const token = process.env.NOTION_API_TOKEN?.trim();
  const dataSourceId = process.env.NOTION_CITATIONS_DATA_SOURCE_ID?.trim();
  if (!token || !dataSourceId) {
    return errorResponse('Collegamento Notion non configurato sul server.', 503);
  }

  const params = new URL(request.url).searchParams;
  const query = params.get('q')?.trim().slice(0, 100) ?? '';
  const onlyFavorites = params.get('favorites') === 'true';
  const cursor = params.get('cursor');
  if (cursor && (cursor.length > 500 || /[\u0000-\u001f\u007f]/u.test(cursor))) {
    return errorResponse('Pagina Notion non valida.', 400);
  }

  const filters: NotionFilter[] = [];
  if (query) filters.push({ or: [
    { property: 'Titolo', title: { contains: query } },
    { property: 'Autore', select: { equals: query } },
    { property: 'Citazione', rich_text: { contains: query } },
    { property: 'Fonte', rich_text: { contains: query } },
  ] });
  if (onlyFavorites) filters.push({ property: 'Preferito', checkbox: { equals: true } });

  const body = {
    page_size: PAGE_SIZE,
    sorts: [{ property: 'Data', direction: 'descending' }],
    ...(cursor ? { start_cursor: cursor } : {}),
    ...(filters.length === 1 ? { filter: filters[0] }
      : filters.length > 1 ? { filter: { and: filters } } : {}),
  };

  try {
    const response = await fetch(`https://api.notion.com/v1/data_sources/${encodeURIComponent(dataSourceId)}/query`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Notion-Version': NOTION_VERSION,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
      cache: 'no-store',
      signal: AbortSignal.timeout(12_000),
    });
    if (!response.ok) {
      console.error('Notion citations query failed:', response.status);
      return errorResponse('Non riesco a leggere il database Citazioni. Verifica che la connessione Notion possa accedervi.', 502);
    }
    const result = record(await response.json());
    const pages = Array.isArray(result.results) ? result.results : [];
    return NextResponse.json({
      items: pages.map(normalizePage).filter(item => item.id && item.quote),
      nextCursor: typeof result.next_cursor === 'string' ? result.next_cursor : null,
      hasMore: result.has_more === true,
    }, { headers: { 'Cache-Control': 'no-store' } });
  } catch {
    return errorResponse('Notion non è raggiungibile in questo momento. Riprova tra poco.', 502);
  }
}
