import { useEffect, useMemo } from 'react';
import { Pencil, Star, UserMinus } from 'lucide-react';
import {
  createColumnHelper,
  createSortedRowModel,
  rowSortingFeature,
  sortFns,
  tableFeatures,
  useTable,
} from '@tanstack/react-table';
import { useLayout } from '../context/LayoutContext';
import { formatPassengerPhone } from '../lib/passengerDisplay';
import { referenceForRoute, routeKey } from '../lib/format';
import { passengerWhatsappUrl } from '../lib/tripPdf';
import { attendanceInfo, nextAttendance, seatAttendance } from '../lib/attendance';
import DocumentCell from './DocumentCell';
import WhatsappIcon from './WhatsappIcon';

const features = tableFeatures({
  rowSortingFeature,
  sortedRowModel: createSortedRowModel(),
  sortFns,
});

const helper = createColumnHelper();
const ICON_COLUMNS = new Set(['whatsapp', 'flag', 'edit', 'remove']);

function sortIndicator(column) {
  const sorted = column.getIsSorted();
  return (
    <span className={`grid-table__sort ${sorted ? 'is-on' : ''}`} aria-hidden>
      {sorted === 'desc' ? '▼' : '▲'}
    </span>
  );
}

export default function PassengerTable({
  passengers,
  origin,
  destination,
  orderSource,
  onTogglePaid,
  onCycleAttendance,
  onToggleFlag,
  onRemove,
  onEdit,
  highlightPersonId,
}) {
  const layout = useLayout();
  const routeClass = routeKey(origin, destination) === 'pirapora-uberlandia' ? 'route-back' : 'route-going';
  // `order` guarda a posição real (para ordenar). `shown` numera só quem vai viajar.
  const { order, shown } = useMemo(() => {
    const source = orderSource ?? passengers;
    const orderMap = {};
    const shownMap = {};
    let going = 0;
    source.forEach((seat, index) => {
      orderMap[seat.id] = index + 1;
      if (!seat.is_cancelled) {
        going += 1;
        shownMap[seat.id] = going;
      }
    });
    return { order: orderMap, shown: shownMap };
  }, [orderSource, passengers]);

  const columns = useMemo(
    () =>
      helper.columns([
        helper.accessor((row) => order[row.id] ?? 0, {
          id: 'number',
          header: 'N.',
          cell: (info) => shown[info.row.original.id] ?? '—',
        }),
        helper.accessor('name', {
          header: 'Nome',
          cell: (info) => info.getValue() || '—',
        }),
        helper.accessor((row) => row.doc_type || '', {
          id: 'docType',
          header: 'Tipo',
          enableSorting: false,
          cell: (info) => (
            <DocumentCell rg={info.row.original.rg} docType={info.row.original.doc_type} part="type" />
          ),
        }),
        helper.accessor((row) => row.rg || '', {
          id: 'document',
          header: 'Número',
          enableSorting: false,
          cell: (info) => (
            <DocumentCell rg={info.row.original.rg} docType={info.row.original.doc_type} part="number" />
          ),
        }),
        helper.accessor((row) => referenceForRoute(row, origin, destination), {
          id: 'reference',
          header: 'Ref.',
          enableSorting: false,
          cell: (info) => info.getValue() || '—',
        }),
        helper.accessor((row) => formatPassengerPhone(row.phone), {
          id: 'phone',
          header: 'Telefone',
          enableSorting: false,
        }),
        helper.display({
          id: 'whatsapp',
          header: 'WhatsApp',
          enableSorting: false,
          cell: (info) => {
            const seat = info.row.original;
            const url = passengerWhatsappUrl(seat.phone, {
              inBrowser: layout === 'desktop',
            });
            return (
              <button
                type="button"
                className="icon-action"
                title={url ? `WhatsApp de ${seat.name}` : 'Sem telefone'}
                aria-label={url ? `WhatsApp de ${seat.name}` : 'Sem telefone'}
                disabled={!url}
                onClick={() => {
                  if (!url) return;
                  const chat = window.open(url, '_blank');
                  if (!chat) window.location.assign(url);
                }}
              >
                <WhatsappIcon />
              </button>
            );
          },
        }),
        helper.accessor((row) => attendanceInfo(seatAttendance(row)).label, {
          id: 'attendance',
          header: 'Status',
          enableSorting: false,
          cell: (info) => {
            const seat = info.row.original;
            const current = attendanceInfo(seatAttendance(seat));
            const next = attendanceInfo(nextAttendance(current.id));
            const Icon = current.icon;
            return (
              <button
                type="button"
                className={`attendance-toggle attendance-toggle--${current.id}`}
                title={`${seat.name}: ${current.label}. Toque para marcar ${next.label}.`}
                aria-label={`${seat.name}: ${current.label}. Toque para marcar ${next.label}.`}
                onClick={() => onCycleAttendance(seat)}
              >
                <Icon size={15} aria-hidden />
                {current.short}
              </button>
            );
          },
        }),
        helper.display({
          id: 'flag',
          header: () => <Star size={14} aria-hidden />,
          enableSorting: false,
          cell: (info) => {
            const seat = info.row.original;
            return (
              <input
                type="checkbox"
                className="flag-toggle"
                checked={Boolean(seat.is_flagged)}
                title={`Destacar ${seat.name}`}
                aria-label={`Destacar ${seat.name}`}
                onChange={() => onToggleFlag(seat)}
              />
            );
          },
        }),
        helper.accessor((row) => (row.is_paid ? 'Pago' : 'Pendente'), {
          id: 'payment',
          header: 'Pagamento',
          enableSorting: false,
          cell: (info) => {
            const seat = info.row.original;
            return (
              <button
                type="button"
                className={[
                  'payment-toggle',
                  `payment-toggle--${seat.is_paid ? 'paid' : 'pending'}`,
                  seat.is_cancelled ? 'payment-toggle--off' : '',
                ]
                  .filter(Boolean)
                  .join(' ')}
                title={seat.is_cancelled ? 'Não entra na conta enquanto estiver Cancelado.' : undefined}
                onClick={() => onTogglePaid(seat)}
              >
                {seat.is_paid ? 'Pago' : 'Pendente'}
              </button>
            );
          },
        }),
        helper.display({
          id: 'edit',
          header: 'Editar',
          enableSorting: false,
          cell: (info) => (
            <button
              type="button"
              className="icon-action"
              title="Editar"
              aria-label="Editar"
              onClick={() => onEdit(info.row.original)}
            >
              <Pencil size={16} />
            </button>
          ),
        }),
        helper.display({
          id: 'remove',
          header: 'Tirar',
          enableSorting: false,
          cell: (info) => (
            <button
              type="button"
              className="icon-action icon-action--danger"
              title="Tirar"
              aria-label="Tirar"
              onClick={() => onRemove(info.row.original)}
            >
              <UserMinus size={16} />
            </button>
          ),
        }),
      ]),
    [order, shown, origin, destination, layout, onTogglePaid, onCycleAttendance, onToggleFlag, onRemove, onEdit],
  );

  useEffect(() => {
    if (!highlightPersonId) return;
    document.querySelector(`[data-person-id="${highlightPersonId}"]`)?.scrollIntoView({ block: 'center' });
  }, [highlightPersonId, passengers]);

  const table = useTable({
    features,
    columns,
    data: passengers,
    getRowId: (row) => row.id,
  });

  return (
    <div className="grid-table-wrap">
      <table className="grid-table passengers-table">
        <thead>
          {table.getHeaderGroups().map((group) => (
            <tr key={group.id}>
              {group.headers.map((header) => {
                const canSort = header.column.getCanSort?.();
                return (
                  <th
                    key={header.id}
                    className={[
                      canSort ? 'is-sortable' : '',
                      ICON_COLUMNS.has(header.column.id) ? 'grid-table__icon' : '',
                      header.column.id === 'number' ? 'passengers-table__number' : '',
                      header.column.id === 'reference' ? routeClass : '',
                    ]
                      .filter(Boolean)
                      .join(' ') || undefined}
                    onClick={canSort ? header.column.getToggleSortingHandler() : undefined}
                  >
                    {header.isPlaceholder ? null : <table.FlexRender header={header} />}
                    {canSort ? sortIndicator(header.column) : null}
                  </th>
                );
              })}
            </tr>
          ))}
        </thead>
        <tbody>
          {table.getRowModel().rows.length === 0 ? (
            <tr>
              <td colSpan={columns.length} className="grid-table__empty">
                Nenhuma pessoa corresponde à busca.
              </td>
            </tr>
          ) : (
            table.getRowModel().rows.map((row) => {
              const seat = row.original;
              const rowClass = [
                seat.is_cancelled ? 'is-cancelled' : '',
                seat.is_flagged ? 'is-flagged-row' : '',
                seat.person_id === highlightPersonId ? 'is-highlighted' : '',
              ]
                .filter(Boolean)
                .join(' ');
              return (
                <tr key={row.id} data-person-id={seat.person_id} className={rowClass || undefined}>
                  {row.getAllCells().map((cell) => (
                    <td
                      key={cell.id}
                      className={
                        cell.column.id === 'payment'
                          ? 'payment-cell'
                          : cell.column.id === 'attendance'
                            ? 'attendance-cell'
                            : ICON_COLUMNS.has(cell.column.id)
                              ? 'grid-table__icon'
                              : cell.column.id === 'number'
                                ? 'passengers-table__number'
                                : cell.column.id === 'name'
                                  ? 'name-cell'
                                  : cell.column.id === 'reference'
                                    ? routeClass
                                    : undefined
                      }
                    >
                      <table.FlexRender cell={cell} />
                    </td>
                  ))}
                </tr>
              );
            })
          )}
        </tbody>
      </table>
    </div>
  );
}
