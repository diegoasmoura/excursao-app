import { useEffect, useState } from 'react';
import { useLayout } from '../context/LayoutContext';

function outerHeight(node) {
  if (!node) return 0;
  return node.offsetHeight + (parseFloat(window.getComputedStyle(node).marginTop) || 0);
}

// No celular e no tablet a barra de navegação fica por cima do fim da tela.
function bottomReserve(layout) {
  if (layout === 'desktop') return 16;
  return (document.querySelector('.app-nav')?.offsetHeight ?? 64) + 8;
}

export function useFitPageSize(element, { min = 4, max = 40, rowHeight = 34, headerHeight = 36, barHeight = 52 } = {}) {
  const layout = useLayout();
  const fallback = layout === 'desktop' ? 20 : layout === 'tablet' ? 12 : 8;
  const [pageSize, setPageSize] = useState(fallback);

  useEffect(() => {
    // Sem a lista na tela (viagem aberta, carregando) mantém o último valor.
    if (!element) return undefined;

    // As maiores alturas já vistas. Só crescem, para o número de linhas não
    // ficar indo e voltando de uma página para outra.
    let row = 0;
    let bar = barHeight;
    let width = window.innerWidth;
    let frame = 0;

    const measure = () => {
      if (window.innerWidth !== width) {
        width = window.innerWidth;
        row = 0;
        bar = barHeight;
      }
      element.querySelectorAll('tbody tr').forEach((tr) => {
        row = Math.max(row, tr.getBoundingClientRect().height);
      });
      bar = Math.max(bar, outerHeight(element.querySelector('.pager')));

      const head = element.querySelector('thead')?.getBoundingClientRect().height || headerHeight;
      const wrap = element.querySelector('.grid-table-wrap');
      const sideScroll = wrap ? wrap.offsetHeight - wrap.clientHeight : 0;

      // Posição da lista na página, sem depender de quanto o pai já rolou.
      const scrolled = window.scrollY + (element.closest('.main-content')?.scrollTop ?? 0);
      const top = element.getBoundingClientRect().top + scrolled;
      // clientHeight não muda quando a barra do navegador do celular some.
      const available = document.documentElement.clientHeight - top - bottomReserve(layout) - bar - head - sideScroll;
      const rows = Math.floor(available / (row || rowHeight));
      setPageSize(Math.min(max, Math.max(min, Number.isFinite(rows) ? rows : fallback)));
    };

    const schedule = () => {
      window.cancelAnimationFrame(frame);
      frame = window.requestAnimationFrame(measure);
    };

    measure();
    schedule();
    window.addEventListener('resize', schedule, { passive: true });
    window.addEventListener('orientationchange', schedule);
    const observer = new ResizeObserver(schedule);
    observer.observe(element);
    // Aviso de erro ou texto acima da lista muda onde ela começa.
    if (element.parentElement) observer.observe(element.parentElement);

    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener('resize', schedule);
      window.removeEventListener('orientationchange', schedule);
      observer.disconnect();
    };
  }, [element, layout, min, max, rowHeight, headerHeight, barHeight, fallback]);

  return pageSize;
}
