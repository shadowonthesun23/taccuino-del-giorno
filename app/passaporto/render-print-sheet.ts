import styles from './passaporto.module.css';

/** Reject a PDF that would cut content or collide with the folio. No silent clamping. */
export function assertPrintableLayout(node: HTMLElement) {
  const problems = Array.from(node.querySelectorAll<HTMLElement>('[data-passport-page]')).filter(page => {
    const inner = page.firstElementChild as HTMLElement | null;
    const content = page.querySelector<HTMLElement>('[data-passport-content]');
    return !inner || !content || inner.scrollHeight > inner.clientHeight + 1
      || content.scrollHeight > content.clientHeight + 1
      || content.scrollWidth > content.clientWidth + 1;
  });
  if (problems.length) {
    const faces = problems.map(page => page.dataset.passportPage).join(', ');
    throw new Error(`Il testo supera lo spazio nelle facciate ${faces}. Occorre un estratto editoriale più breve prima di stampare.`);
  }
}

async function waitForPrintImages(node: HTMLElement) {
  // Allow the portrait's saved-source/initials fallback to settle after an image error.
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const images = Array.from(node.querySelectorAll('img'));
    await Promise.allSettled(images.map(image => image.decode()));
    await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
    const current = Array.from(node.querySelectorAll('img'));
    if (current.every(image => image.complete && image.naturalWidth > 0)) return;
  }
  throw new Error('Un’immagine non è disponibile. Attendi il caricamento e riprova.');
}

export async function renderPrintSheet(targetId: string) {
  const node = document.getElementById(targetId);
  if (!node) throw new Error('Foglio da esportare non trovato.');
  await document.fonts.ready;
  await waitForPrintImages(node);

  // Capture the same rendered faces, applying print order and rotations only to
  // a temporary copy. Its parent preserves the approved fonts and CSS variables.
  const container = document.createElement('div');
  container.className = styles.exportOnly;
  container.setAttribute('aria-hidden', 'true');
  container.inert = true;
  const printNode = node.cloneNode(true) as HTMLElement;
  printNode.removeAttribute('id');
  printNode.classList.add(styles.printSheet);
  container.appendChild(printNode);
  node.parentElement!.appendChild(container);
  try {
    await waitForPrintImages(printNode);
    assertPrintableLayout(printNode);
    const { toJpeg } = await import('html-to-image');
    // JPEG is an internal PDF image only. A4 at 300 dpi: 3508 × 2480 pixels.
    return await toJpeg(printNode, {
      backgroundColor: '#ffffff',
      includeQueryParams: true,
      pixelRatio: 1,
      canvasWidth: Math.round(297 / 25.4 * 300),
      canvasHeight: Math.round(210 / 25.4 * 300),
      quality: 1,
    });
  } finally {
    container.remove();
  }
}
