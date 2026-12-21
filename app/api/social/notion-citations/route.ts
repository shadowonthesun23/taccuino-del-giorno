import { NextResponse } from 'next/server';
import { getEditorAuthorization } from '@/lib/editor-auth';

const NOTION_VERSION = '2026-03-11';
const PAGE_SIZE = 50;
const BODY_FETCH_CONCURRENCY = 8;

type NotionRecord = Record<string, unknown>;
type NotionFilter = Record<string, unknown>;

interface CitationItem {
  id: string;
  url: string;
  title: string;
  author: string;
  quote: string;
  source: string;
  date: string;
  favorite: boolean;
  tags: string[];
}

function record(value: unknown): NotionRecord {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as NotionRecord : {};
}

function richTextToPlain(parts: unknown) {
  if (!Array.isArray(parts)) return '';
  return parts.map(part => {
    const item = record(part);
    if (typeof item.plain_text === 'string') return item.plain_text;
    return typeof record(item.text).content === 'string' ? record(item.text).content as string : '';
  }).join('');
}

function textFromProperty(properties: NotionRecord, name: string, key: 'title' | 'rich_text') {
  return richTextToPlain(record(properties[name])[key]);
}

function normalizePage(value: unknown): CitationItem {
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
    quote: textFromProperty(properties, 'Citazione', 'rich_text').trim(),
    source: textFromProperty(properties, 'Fonte', 'rich_text'),
    date: typeof dateProperty === 'string' ? dateProperty : '',
    favorite,
    tags: Array.isArray(tags) ? tags.map(tag => record(tag).name).filter((tag): tag is string => typeof tag === 'string') : [],
  };
}

const TEXT_BLOCK_TYPES = new Set([
  'paragraph',
  'quote',
  'callout',
  'heading_1',
  'heading_2',
  'heading_3',
  'bulleted_list_item',
  'numbered_list_item',
  'toggle',
]);

function blockText(value: unknown) {
  const block = record(value);
  const type = typeof block.type === 'string' ? block.type : '';
  if (!TEXT_BLOCK_TYPES.has(type)) return '';
  return richTextToPlain(record(block[type]).rich_text).trim();
}

function normalizeForMatch(value: string) {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[«»“”"'’]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

// Recent rows keep the quote in the page body, often signed at the end with
// the author and/or the work ("— Dino Buzzati, Il deserto dei Tartari" or
// separate trailing lines). Strip those signature lines so the card shows
// the quote only; reuse the work as source when the Fonte property is empty.
function extractBodyQuote(blocks: unknown[], author: string) {
  const lines = blocks
    .flatMap(block => blockText(block).split('\n'))
    .map(line => line.trim())
    .filter(Boolean);
  const authorKey = normalizeForMatch(author);
  let signatureSource = '';

  while (lines.length > 1) {
    const last = lines[lines.length - 1];
    const unsigned = last.replace(/^[—–\-·•]\s*/, '').trim();
    const lastKey = normalizeForMatch(unsigned);
    const isDashSignature = /^[—–]\s*\S/.test(last) && last.length <= 140;
    const mentionsAuthor = authorKey.length > 2
      && (lastKey === authorKey
        || lastKey.startsWith(`${authorKey},`)
        || lastKey.startsWith(`${authorKey} -`)
        || lastKey.startsWith(`${authorKey} –`)
        || lastKey.startsWith(`${authorKey} —`)
        || lastKey.startsWith(`${authorKey} (`)
        || lastKey.endsWith(`, ${authorKey}`)
        || lastKey.endsWith(` - ${authorKey}`)
        || lastKey.endsWith(` – ${authorKey}`)
        || lastKey.endsWith(` — ${authorKey}`));
    if (!isDashSignature && !mentionsAuthor) break;

    if (!signatureSource) {
      const commaIndex = unsigned.indexOf(',');
      if (mentionsAuthor && commaIndex > 0) {
        const before = normalizeForMatch(unsigned.slice(0, commaIndex));
        const after = unsigned.slice(commaIndex + 1).trim();
        signatureSource = before === authorKey ? after : unsigned.slice(0, commaIndex).trim();
      } else if (isDashSignature && !mentionsAuthor) {
        signatureSource = unsigned;
      }
    }
    lines.pop();
  }

  return { quote: lines.join('\n').trim(), source: signatureSource };
}

async function fetchBodyQuote(item: CitationItem, token: string): Promise<CitationItem> {
  try {
    const response = await fetch(
      `https://api.notion.com/v1/blocks/${encodeURIComponent(item.id)}/children?page_size=100`,
      {
        headers: {
          Authorization: `Bearer ${token}`,
          'Notion-Version': NOTION_VERSION,
        },
        cache: 'no-store',
        signal: AbortSignal.timeout(8_000),
      },
    );
    if (!response.ok) return item;
    const result = record(await response.json());
    const blocks = Array.isArray(result.results) ? result.results : [];
    const { quote, source } = extractBodyQuote(blocks, item.author);
    if (!quote) return item;
    return { ...item, quote, source: item.source || source };
  } catch {
    return item;
  }
}

// Fill quotes missing from the property by reading the page body. Only the
// rows that need it are fetched, a few at a time, and a failed row simply
// stays without a quote instead of failing the whole list.
async function fillMissingQuotes(items: CitationItem[], token: string) {
  const missing = items.filter(item => item.id && !item.quote);
  for (let start = 0; start < missing.length; start += BODY_FETCH_CONCURRENCY) {
    const batch = missing.slice(start, start + BODY_FETCH_CONCURRENCY);
    const filled = await Promise.all(batch.map(item => fetchBodyQuote(item, token)));
    filled.forEach((item, index) => {
      const target = items.indexOf(batch[index]);
      if (target >= 0) items[target] = item;
    });
  }
  return items;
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
    const items = await fillMissingQuotes(pages.map(normalizePage), token);
    return NextResponse.json({
      items: items.filter(item => item.id && item.quote),
      nextCursor: typeof result.next_cursor === 'string' ? result.next_cursor : null,
      hasMore: result.has_more === true,
    }, { headers: { 'Cache-Control': 'no-store' } });
  } catch {
    return errorResponse('Notion non è raggiungibile in questo momento. Riprova tra poco.', 502);
  }
}
