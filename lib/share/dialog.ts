const focusSelector = 'button:not([disabled]), a[href], input:not([disabled]), textarea:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

export function isShareBackdropClick(event: Pick<MouseEvent, 'target' | 'clientX' | 'clientY'>, dialog: HTMLDialogElement): boolean {
  if (event.target !== dialog) return false;
  const box = dialog.getBoundingClientRect();
  return event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom;
}

/** Native showModal provides top-layer isolation and inert Home; explicit handlers cover dynamic focusables too. */
export function mountShareDialog(dialog: HTMLDialogElement, close: () => void, trigger: HTMLElement | null): () => void {
  const doc = dialog.ownerDocument, win = doc.defaultView!;
  const body = doc.body;
  const properties = ['overflow', 'position', 'top', 'left', 'width', 'padding-right'];
  const previous = properties.map(name => ({ name, value: body.style.getPropertyValue(name), priority: body.style.getPropertyPriority(name) }));
  const { scrollX, scrollY } = win;
  const scrollbar = Math.max(0, win.innerWidth - doc.documentElement.clientWidth);
  const padding = parseFloat(win.getComputedStyle(body).paddingRight) || 0;
  body.style.overflow = 'hidden';
  body.style.position = 'fixed';
  body.style.top = `${-scrollY}px`;
  body.style.left = `${-scrollX}px`;
  body.style.width = '100%';
  if (scrollbar) body.style.paddingRight = `${padding + scrollbar}px`;
  dialog.showModal();
  const focusables = () => Array.from(dialog.querySelectorAll<HTMLElement>(focusSelector))
    .filter(element => !element.hidden && element.getClientRects().length > 0);
  const focusFirst = () => (focusables()[0] ?? dialog).focus({ preventScroll: true });
  focusFirst();
  const handleKey = (event: KeyboardEvent) => {
    if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); close(); return; }
    if (event.key !== 'Tab') return;
    const items = focusables(), first = items[0], last = items[items.length - 1];
    if (!first) { event.preventDefault(); dialog.focus({ preventScroll: true }); return; }
    if (!dialog.contains(doc.activeElement) || event.shiftKey && doc.activeElement === first || !event.shiftKey && doc.activeElement === last) {
      event.preventDefault();
      (event.shiftKey ? last : first).focus({ preventScroll: true });
    }
  };
  const containFocus = (event: FocusEvent) => {
    if (!dialog.contains(event.target as Node)) focusFirst();
  };
  doc.addEventListener('keydown', handleKey, true);
  doc.addEventListener('focusin', containFocus);
  return () => {
    doc.removeEventListener('keydown', handleKey, true);
    doc.removeEventListener('focusin', containFocus);
    if (dialog.open) dialog.close();
    for (const { name, value, priority } of previous) {
      if (value) body.style.setProperty(name, value, priority); else body.style.removeProperty(name);
    }
    win.scrollTo(scrollX, scrollY);
    if (trigger?.isConnected) trigger.focus({ preventScroll: true });
  };
}
