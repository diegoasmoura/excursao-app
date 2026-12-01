import { useEffect, useMemo, useRef, useState } from 'react';

export function usePagedItems(items, pageSize, resetKey = '') {
  // Guarda o primeiro item à vista, e não o número da página: assim, quando muda
  // quantas linhas cabem (girar o celular, barra do navegador), o pai continua
  // no mesmo ponto da lista.
  const [first, setFirst] = useState(0);
  const lastResetKey = useRef(resetKey);
  const total = items.length;
  const size = Math.max(1, pageSize);
  const pageCount = Math.max(1, Math.ceil(total / size));

  // Só busca, filtro e ordem voltam para o começo.
  useEffect(() => {
    if (lastResetKey.current === resetKey) return;
    lastResetKey.current = resetKey;
    setFirst(0);
  }, [resetKey]);

  const page = Math.min(Math.floor(first / size), pageCount - 1);
  const start = page * size;
  const slice = useMemo(() => items.slice(start, start + size), [items, start, size]);

  return {
    page,
    setPage: (next) => setFirst(Math.max(0, next) * size),
    pageCount,
    pageSize: size,
    slice,
    total,
    from: total === 0 ? 0 : start + 1,
    to: start + slice.length,
  };
}
