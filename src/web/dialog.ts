import { useEffect, useRef } from 'preact/hooks';

const stack: HTMLElement[] = [];
export function useDialog(open: boolean, close: () => void) {
  const ref = useRef<HTMLDivElement>(null);
  const closeRef = useRef(close);
  closeRef.current = close;
  useEffect(() => {
    const node = ref.current;
    if (!open || !node) return;
    const previous = document.activeElement as HTMLElement | null;
    stack.push(node);
    const candidates = () => [...node.querySelectorAll<HTMLElement>('button:not(:disabled), a[href], input:not(:disabled), textarea, select, [tabindex="0"]')].filter((el) => el.getClientRects().length > 0 && !el.closest('[inert]'));
    const focusTimer = window.setTimeout(() => (candidates()[0] || node).focus(), 30);
    const onKey = (event: KeyboardEvent) => {
      if (stack.at(-1) !== node) return;
      if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); closeRef.current(); }
      if (event.key === 'Tab') {
        const list = candidates();
        if (!list.length) { event.preventDefault(); node.focus(); return; }
        const first = list[0], last = list[list.length - 1];
        if (event.shiftKey && (document.activeElement === first || !node.contains(document.activeElement))) { event.preventDefault(); last.focus(); }
        else if (!event.shiftKey && (document.activeElement === last || !node.contains(document.activeElement))) { event.preventDefault(); first.focus(); }
      }
    };
    document.addEventListener('keydown', onKey, true);
    return () => {
      clearTimeout(focusTimer);
      const index = stack.indexOf(node);
      if (index >= 0) stack.splice(index, 1);
      document.removeEventListener('keydown', onKey, true);
      requestAnimationFrame(() => {
        if (stack.length) return;
        if (previous?.isConnected && !previous.closest('[inert]')) previous.focus();
        else document.querySelector<HTMLElement>('.side-nav [aria-current], .nav [aria-current]')?.focus();
      });
    };
  }, [open]);
  return ref;
}
