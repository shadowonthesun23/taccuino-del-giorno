function normalizePoemLine(line: string) {
  return line.replace(/\s+/gu, ' ').trim();
}

export function getSocialPoemExcerpt(text: string) {
  const lines = text
    .split(/\r?\n/u)
    .map(normalizePoemLine)
    .filter(Boolean);
  if (!lines.length) return '';

  const selected: string[] = [];
  let length = 0;
  for (const line of lines) {
    if (selected.length >= 16) break;
    const separatorLength = selected.length > 0 ? 1 : 0;
    if (length + separatorLength + line.length > 1180) break;
    selected.push(line);
    length += separatorLength + line.length;
  }

  if (!selected.length) return `${lines[0].slice(0, 1179).trimEnd()}…`;
  if (selected.length < lines.length) {
    selected[selected.length - 1] = `${selected[selected.length - 1].replace(/[,:;–—-]+$/u, '').trim()}…`;
  }
  return selected.join('\n');
}
