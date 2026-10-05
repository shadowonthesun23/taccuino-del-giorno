import { ShareLayoutError, type PoemSharePage, type ShareMeasuredUnit } from './types.ts';

/** Prefer entire stanzas. Oversized stanzas are divided only between whole verses. */
export function paginateShareUnits(
  units: ShareMeasuredUnit[],
  capacity: number,
  noteHeadingHeight: number,
): PoemSharePage[] {
  const groups: ShareMeasuredUnit[][] = [];
  for (const unit of units) {
    const lastGroup = groups.at(-1);
    const previous = lastGroup?.at(-1);
    if (previous && previous.kind === unit.kind && previous.stanza === unit.stanza) lastGroup!.push(unit);
    else groups.push([unit]);
  }

  const pages: PoemSharePage[] = [];
  let current: ShareMeasuredUnit[] = [];
  let height = 0;
  let hasNote = false;
  const finishPage = () => {
    if (current.length) pages.push({ index: pages.length + 1, total: 0, units: current, contentHeight: height });
    current = [];
    height = 0;
    hasNote = false;
  };

  for (const group of groups) {
    const isNote = group[0].kind === 'note';
    const groupHeight = group.reduce((sum, unit) => sum + unit.height, 0);
    const intro = isNote && !hasNote ? noteHeadingHeight : 0;
    const fullPageHeight = groupHeight + (isNote ? noteHeadingHeight : 0);
    if (current.length && height + groupHeight + intro > capacity && fullPageHeight <= capacity) finishPage();

    for (const unit of group) {
      const extra = () => unit.kind === 'note' && !hasNote ? noteHeadingHeight : 0;
      if (height + unit.height + extra() > capacity) finishPage();
      if (unit.height + extra() > capacity) {
        throw new ShareLayoutError(`Il ${unit.kind === 'verse' ? 'verso' : 'paragrafo della nota'} ${unit.id} supera una pagina alla dimensione leggibile prevista. Il testo non è stato tagliato: serve una scelta editoriale per questo caso.`);
      }
      height += unit.height + extra();
      current.push(unit);
      hasNote ||= unit.kind === 'note';
    }
  }
  finishPage();
  for (const page of pages) page.total = pages.length;
  return pages;
}
