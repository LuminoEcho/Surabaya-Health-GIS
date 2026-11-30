/**
 * Menggulir elemen di dalam satu-satunya area gulir aplikasi.
 *
 * `element.scrollIntoView()` menggulir SEMUA leluhur yang dapat digulir,
 * termasuk dokumen. Pada cangkang setinggi layar itu menggeser bilah atas dan
 * sidebar keluar pandangan. Helper ini hanya mengubah scrollTop
 * `.app__content`, sehingga kerangka aplikasi tetap di tempatnya.
 */

export function scrollWithinContent(
  element: HTMLElement | null,
  align: 'start' | 'center' = 'start',
): void {
  if (!element) return;

  const content = element.closest<HTMLElement>('.app__content');
  if (!content) {
    element.scrollIntoView({ block: align });
    return;
  }

  const elementRect = element.getBoundingClientRect();
  const contentRect = content.getBoundingClientRect();
  const relativeTop = elementRect.top - contentRect.top;

  const target =
    align === 'center'
      ? content.scrollTop + relativeTop - (content.clientHeight - elementRect.height) / 2
      : content.scrollTop + relativeTop - 8;

  content.scrollTop = Math.max(0, Math.min(target, content.scrollHeight - content.clientHeight));
}
