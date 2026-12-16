import { useEffect, useState } from 'react';
import DialogPortal from './DialogPortal';
import { api } from '../lib/api';
import { displayPlace, formatTripDate } from '../lib/format';
import { formatPassengerPhone, inferDocType, maskDocument } from '../lib/passengerDisplay';

const TRIPS_SHOWN = 3;

function reason(pair) {
  if (pair.same_document && pair.same_name) return 'Mesmo documento e mesmo nome.';
  if (pair.same_document) return 'Mesmo documento, nomes diferentes. Pode ser parente com o documento do outro.';
  return 'Mesmo nome, mas o documento é diferente ou está faltando.';
}

function PersonCard({ person, keep, onKeep }) {
  const docType = person.doc_type || inferDocType(person.rg);
  const more = person.trips.length - TRIPS_SHOWN;
  return (
    <label className={`merge-card ${keep ? 'is-keep' : ''}`}>
      <span className="merge-card__choice">
        <input type="radio" name="merge-keep" checked={keep} onChange={onKeep} />
        {keep ? 'Este fica' : 'Ficar com este'}
      </span>
      <strong className="merge-card__name">{person.name}</strong>
      <dl>
        <dt>Telefone</dt>
        <dd>{formatPassengerPhone(person.phone)}</dd>
        <dt>{docType}</dt>
        <dd>{maskDocument(person.rg, docType) || '—'}</dd>
        <dt>UDI x Pira</dt>
        <dd>{person.reference_point || '—'}</dd>
        <dt>Pira x UDI</dt>
        <dd>{person.reference_point_back || '—'}</dd>
        <dt>Viagens</dt>
        <dd>
          {person.trips.length === 0 && 'Nenhuma'}
          {person.trips.slice(0, TRIPS_SHOWN).map((trip) => (
            <span key={trip.trip_id} className="merge-card__trip">
              {formatTripDate(trip.trip_date)}, de {displayPlace(trip.origin)}
            </span>
          ))}
          {more > 0 && <span className="merge-card__trip">e mais {more}</span>}
        </dd>
      </dl>
    </label>
  );
}

/** Mostra os cadastros repetidos de dois em dois. Nada muda sem tocar em Juntar. */
export default function MergeDialog({ onClose, onChanged }) {
  const [pairs, setPairs] = useState(null);
  const [merges, setMerges] = useState([]);
  const [index, setIndex] = useState(0);
  const [keepId, setKeepId] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [last, setLast] = useState(null);

  const load = async () => {
    const { data, error: loadError } = await api.getDuplicates();
    if (loadError) {
      setError(loadError.message);
      return;
    }
    setPairs(data.pairs);
    setMerges(data.merges);
    setIndex((current) => (current < data.pairs.length ? current : 0));
    setKeepId(null);
  };

  useEffect(() => {
    load();
  }, []);

  const pair = pairs?.[index];
  const keep = pair && (pair.people.find((person) => person.id === keepId) ?? pair.people[0]);
  const other = pair && pair.people.find((person) => person.id !== keep.id);

  const act = async (call, after) => {
    setBusy(true);
    setError(null);
    const { data, error: actError } = await call();
    if (actError) setError(actError.message);
    else {
      after?.(data);
      await load();
    }
    setBusy(false);
  };

  const merge = () =>
    act(() => api.mergePeople({ keepId: keep.id, removeId: other.id }), (data) => {
      setLast(data);
      onChanged?.();
    });
  const distinct = () => act(() => api.markDistinct([keep.id, other.id]), () => setLast(null));
  const undo = (id) =>
    act(() => api.undoMerge(id), () => {
      setLast(null);
      onChanged?.();
    });
  const skip = () => {
    setIndex((index + 1) % pairs.length);
    setKeepId(null);
    setLast(null);
    setError(null);
  };

  return (
    <DialogPortal onClose={onClose}>
    <div className="confirm-overlay" onClick={onClose}>
      <div className="confirm-dialog confirm-dialog--wide" role="dialog" aria-label="Juntar repetidos" onClick={(event) => event.stopPropagation()}>
        <h2>Juntar repetidos</h2>
        {error && (
          <div className="feedback-warning" role="alert">
            <strong>{error}</strong>
          </div>
        )}
        {last && (
          <div className="feedback-success merge-done" role="status">
            <strong>Cadastros de {last.kept_name} juntados.</strong>
            <button type="button" className="table-link" onClick={() => undo(last.id)} disabled={busy}>
              Desfazer
            </button>
          </div>
        )}

        {!pairs && !error && <p>Procurando cadastros repetidos...</p>}
        {pairs?.length === 0 && <p>Nenhum cadastro repetido para conferir.</p>}

        {pair && (
          <>
            <p>
              <strong>{index + 1} de {pairs.length}.</strong> {reason(pair)}
            </p>
            <div className="merge-cards">
              {pair.people.map((person) => (
                <PersonCard
                  key={person.id}
                  person={person}
                  keep={person.id === keep.id}
                  onKeep={() => setKeepId(person.id)}
                />
              ))}
            </div>
            {pair.shared_trips.length > 0 && (
              <div className="feedback-warning">
                Os dois estão na viagem de{' '}
                <strong>{pair.shared_trips.map((trip) => formatTripDate(trip.trip_date)).join(', ')}</strong>. Se juntar,
                fica um lugar só.
              </div>
            )}
            <p>Se juntar, as viagens passam para quem fica e o que estiver vazio é completado.</p>
            <div className="confirm-dialog__actions merge-actions">
              {pairs.length > 1 && (
                <button type="button" className="btn btn-secondary" onClick={skip} disabled={busy}>
                  Pular
                </button>
              )}
              <button type="button" className="btn btn-secondary" onClick={distinct} disabled={busy}>
                Não é a mesma pessoa
              </button>
              <button type="button" className="btn btn-primary" onClick={merge} disabled={busy}>
                Juntar
              </button>
            </div>
          </>
        )}

        {merges.length > 0 && (
          <details className="merge-history">
            <summary>Últimas junções ({merges.length})</summary>
            <ul>
              {merges.map((item) => (
                <li key={item.id}>
                  <span>
                    {item.removed_name} → {item.kept_name}, {new Date(item.created_at).toLocaleDateString('pt-BR')}
                  </span>
                  <button type="button" className="table-link" onClick={() => undo(item.id)} disabled={busy}>
                    Desfazer
                  </button>
                </li>
              ))}
            </ul>
          </details>
        )}
        <div className="confirm-dialog__actions merge-actions">
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            Fechar
          </button>
        </div>
      </div>
    </div>
    </DialogPortal>
  );
}
