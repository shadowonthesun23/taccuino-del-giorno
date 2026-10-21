import { getFirstSentence } from './first-sentence.ts';

const EDITORIAL_SELECTION_PREFIX = /^\s*scelta\s+editoriale\s*(?::|[—–-])\s*/iu;
const DEFAULT_AUTHOR_TEASER_MAX_LENGTH = 112;
const DIRECT_QUALIFICATION = /^(?:(?:un|uno|una|un['’])\s*)?(?:(?:celebre|grande|prolifico|importante|illustre)\s+)?(?:scrittor[ei]|scrittric[ei]|poet[ai]|poetess[ae]|filosof[oa]|giornalist[ai]|narrator[ei]|narratric[ei]|romanzier[ei]|enciclopedist[ai]|critic[oa]|saggist[ai]|drammaturg[oa]|sceneggiator[ei]|artist[ai]|pittor[ei]|pittric[ei]|scultor[ei]|scultric[ei]|architett[oa]|compositor[ei]|compositric[ei]|musicist[ai]|regist[ai]|attor[ei]|attric[ei]|danzator[ei]|danzatric[ei]|coreograf[oa]|fotograf[oa]|pensator[ei]|pensatric[ei]|matematic[oa]|direttor[ei]|direttric[ei]|storic[oa]|scienziat[oa]|teolog[oa])\b/iu;
const SUSPENDED_ENDING = /(?:\b(?:per|di|che|con|nel|nello|nella|nei|negli|nelle|del|dello|della|dei|degli|delle|e|ed|o|a|ad|da|dal|dalla|al|alla|il|lo|la|i|gli|le|un|uno|una|in|su|tra|fra|come|cui|suo|sua|suoi|sue)|['’])$/iu;
const QUALIFICATION_MODIFIER = /\s+(?:che|il quale|la quale|le cui|i cui|per|con|tra|fra|insignit[oa]|considerat[oa]|not[oa]|ricordat[oa]|attent[oa])\b/iu;

export function sanitizeAuthorDescription(description: string): string {
  return description.replace(EDITORIAL_SELECTION_PREFIX, '');
}

/** Read an explicit identification from the opening; never infer a profession. */
function extractAuthorQualification(description: string, authorName = ''): { text: string; ending: string; independentExcerpt: boolean } | null {
  let opening = sanitizeAuthorDescription(description).trim().replace(/\s+/gu, ' ');
  const name = authorName.trim().replace(/\s+/gu, ' ');
  const escapedName = name.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');
  const anchor = escapedName
    ? new RegExp(`(?<![\\p{L}\\p{N}])${escapedName}(?=\\s)`, 'iu').exec(opening)
    : null;
  const firstSentence = /^[\s\S]*?[.!?…](?=\s|$)/u.exec(opening)?.[0] || '';
  const directSentence = DIRECT_QUALIFICATION.test(opening) && firstSentence && (!anchor || anchor.index >= firstSentence.length)
    ? firstSentence : '';
  let apposition = '';
  if (anchor) {
    const beforeName = opening.slice(0, anchor.index).trim();
    // Also accept a saved qualification before the name, followed by chronology.
    if (DIRECT_QUALIFICATION.test(beforeName) && beforeName.endsWith(',') && !/[.!?…]/u.test(beforeName)) {
      apposition = beforeName.slice(0, -1).trim();
    }
    opening = opening.slice(anchor.index + anchor[0].length).trimStart();
  } else {
    opening = opening.replace(/^(?:Nato|Nata|Scomparso|Scomparsa)\b[^.!?…]*?,\s*/iu, '');
  }
  const identification = /^(?:è stato|è stata|fu|è(?=\s+(?:un|uno|una)\b))\s+(.+)/iu.exec(opening)?.[1];
  const candidate = directSentence || identification || apposition || (!anchor && DIRECT_QUALIFICATION.test(opening) ? opening : '');
  if (!candidate) return null;
  const sentence = /^([\s\S]*?)([.!?…])(?=\s|$)/u.exec(candidate);
  const sentenceText = (sentence?.[1] || candidate).trim();
  const text = sentenceText
    .split(/,\s+(?:figura\b|tra le figure\b|celebre\b|considerat[oa]\b)/iu, 1)[0].trim();
  if (!text || /[<>:;]/u.test(text) || /[,–—-]$/u.test(text)) return null;
  // Reuse the saved sentence ending, including when its opening is an apposition.
  const ending = sentence?.[2] || (apposition ? opening.match(/[.!?…](?=\s|$)/u)?.[0] : '') || '';
  return { text, ending, independentExcerpt: candidate === apposition || text !== sentenceText };
}

/** Social captions need a complete qualification, so retain their conservative limit. */
export function getAuthorQualification(description: string, authorName = ''): string {
  const qualification = extractAuthorQualification(description, authorName)?.text || '';
  return qualification.length >= 15 && qualification.length <= 110 ? qualification : '';
}

function isCompleteAuthorUnit(text: string): boolean {
  const body = text.replace(/[.!?]$/u, '').trim();
  return Boolean(body) && !/[<>:;…]|\.{2}|[,–—-]$/u.test(text) && !SUSPENDED_ENDING.test(body)
    && !/[()[\]{}]/u.test(body);
}

function finishAuthorQualification(text: string): string {
  const withoutArticle = text.replace(/^(?:un|uno|una)\s+/iu, '');
  const unit = DIRECT_QUALIFICATION.test(withoutArticle) ? withoutArticle : text;
  return `${unit.charAt(0).toLocaleUpperCase('it-IT')}${unit.slice(1)}.`;
}

/** Keep a professional noun phrase and its role list; stop before dependent modifiers. */
function getAutonomousQualification(text: string): string {
  const parts = text.split(/,\s*/u);
  if (!DIRECT_QUALIFICATION.test(parts[0])) return '';
  const roles = [parts[0]];
  for (const part of parts.slice(1)) {
    if (!DIRECT_QUALIFICATION.test(part.replace(/^(?:e|ed)\s+/iu, ''))) break;
    roles.push(part);
  }
  const unit = roles.join(', ').split(QUALIFICATION_MODIFIER, 1)[0].trim();
  return isCompleteAuthorUnit(unit) ? unit : '';
}

/** Select complete saved units. The preferred length never authorizes string truncation. */
export function getAuthorShortDescription(description: string, authorName = '', preferredLength = 120): string {
  const qualification = extractAuthorQualification(description, authorName);
  const autonomous = qualification ? getAutonomousQualification(qualification.text) : '';
  // Keep brief inline modifiers; a separate comma apposition may still be omitted.
  const savedQualification = qualification && /[.!?]/u.test(qualification.ending)
    && isCompleteAuthorUnit(`${qualification.text}${qualification.ending}`) ? qualification.text : '';
  const separateApposition = autonomous && qualification?.text.startsWith(`${autonomous},`);
  if (savedQualification && savedQualification.length <= preferredLength && !separateApposition) return finishAuthorQualification(savedQualification);

  const savedFragment = qualification?.ending === '…' || /\.{2}$/u.test(qualification?.text || '');
  const autonomousIsComplete = autonomous && (!savedFragment || qualification?.independentExcerpt || autonomous !== qualification?.text);
  if (autonomousIsComplete && autonomous.length <= preferredLength) return finishAuthorQualification(autonomous);

  const opening = sanitizeAuthorDescription(description).trim().replace(/\s+/gu, ' ');
  const firstSentence = opening.match(/^[\s\S]*?[.!?](?=\s|$)/u)?.[0] || '';
  const sentenceBody = firstSentence.slice(0, -1).trim();
  if (firstSentence.length <= preferredLength && /\s/u.test(sentenceBody) && isCompleteAuthorUnit(sentenceBody)) {
    return `${firstSentence.charAt(0).toLocaleUpperCase('it-IT')}${firstSentence.slice(1)}`;
  }

  const socialQualification = getAuthorQualification(description, authorName);
  if (socialQualification && qualification && /[.!?]/u.test(qualification.ending)
    && isCompleteAuthorUnit(`${socialQualification}${qualification.ending}`)) {
    return finishAuthorQualification(socialQualification);
  }

  // A profession explicitly present at the start is the last safe, complete unit.
  const essential = qualification?.text.match(DIRECT_QUALIFICATION)?.[0] || '';
  return essential ? finishAuthorQualification(essential) : '';
}

export function getAuthorTeaser(text: string, maxLength = DEFAULT_AUTHOR_TEASER_MAX_LENGTH): string {
  const firstSentence = getFirstSentence(text);
  const cleanedSentence = firstSentence
    .replace(/\s*[([{][^\])}]*[\])}]/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim();

  if (cleanedSentence.length <= maxLength) return cleanedSentence;

  const prefix = cleanedSentence.slice(0, maxLength);
  const boundary = Math.max(
    prefix.lastIndexOf(','),
    prefix.lastIndexOf(';'),
    prefix.lastIndexOf(':'),
    prefix.lastIndexOf(' — '),
    prefix.lastIndexOf(' – '),
  );
  const minimumBoundary = maxLength === DEFAULT_AUTHOR_TEASER_MAX_LENGTH
    ? 48
    : Math.max(48, Math.floor(maxLength * 0.45));

  if (boundary >= minimumBoundary) {
    return `${prefix.slice(0, boundary).replace(/[,:;–—-]+$/u, '').trim()}…`;
  }

  const words = prefix.trim().split(/\s+/u);
  let teaser = words.slice(0, -1).join(' ');
  while (/\b(?:e|ed|di|del|della|dei|degli|delle|il|lo|la|i|gli|le|un|uno|una|che|con|per|in|a|da|nel|nella|è|fu|ha)$/iu.test(teaser)) {
    teaser = teaser.replace(/\s+\S+$/u, '');
  }

  return `${teaser.replace(/[,:;–—-]+$/u, '').trim()}…`;
}
