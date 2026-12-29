import { useEffect, useMemo, useState } from 'react';
import { ChevronDown, Pencil, Plus, Users } from 'lucide-react';
import { api } from '../lib/api';
import { matchesSearch } from '../lib/format';
import { SEAT_TAGS, buildTravelGroups, seatWish, toggleTag } from '../lib/travelGroups';
import DialogPortal from './DialogPortal';

function GroupDialog({ group, passengers, groups, saving, error, onClose, onSave, onReset }) {
  const [picked, setPicked] = useState(() => group.seats.map((seat) => seat.id));
  const [tags, setTags] = useState(group.tags);
  const [note, setNote] = useState(group.note);
  const [query, setQuery] = useState('');
  const started = group.seats.map((seat) => seat.id);
  const isNew = started.length === 0;

  // Quem já estava no grupo fica em cima; a ordem não muda ao marcar.
  const people = [
    ...passengers.filter((seat) => started.includes(seat.id)),
    ...passengers.filter((seat) => !started.includes(seat.id)),
  ].filter((seat) => !query.trim() || matchesSearch([seat.name], query));

  const company = (seat) => {
    const other = groups.find((item) => item.key !== group.key && item.seats.some((member) => member.id === seat.id));
    const friend = other?.seats.find((member) => member.id !== seat.id);
    return friend ? `Hoje está com ${friend.name}` : '';
  };

  const submit = (event) => {
    event.preventDefault();
    onSave({ id: group.id, seat_ids: picked, removed_ids: started.filter((id) => !picked.includes(id)), tags, note });
  };

  return (
    <DialogPortal onClose={onClose}>
    <div className="confirm-overlay" onClick={onClose}>
      <form className="confirm-dialog confirm-dialog--wide" onClick={(event) => event.stopPropagation()} onSubmit={submit}>
        <h2>{isNew ? 'Novo grupo ou lugar' : 'Mudar grupo'}</h2>
        <p>Marque quem viaja junto. Para pedir lugar para uma pessoa só, marque só ela.</p>
        <input
          className="form-input"
          placeholder="Buscar pessoa"
          aria-label="Buscar pessoa"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        <div className="group-people">
          {people.map((seat) => {
            const on = picked.includes(seat.id);
            const hint = on ? '' : company(seat);
            return (
              <label key={seat.id} className={`pdf-columns__row${on ? ' is-on' : ''}`}>
                <input
                  type="checkbox"
                  checked={on}
                  onChange={() => setPicked(on ? picked.filter((id) => id !== seat.id) : [...picked, seat.id])}
                />
                <span>
                  {seat.name}
                  {hint && <small>{hint}</small>}
                </span>
              </label>
            );
          })}
          {people.length === 0 && <p>Ninguém com este nome nesta viagem.</p>}
        </div>

        <h3 className="group-title">Lugar no ônibus</h3>
        <div className="group-tags">
          {SEAT_TAGS.map((tag) => (
            <button
              key={tag.id}
              type="button"
              className={`filter-chip ${tags.includes(tag.id) ? 'is-on' : ''}`}
              aria-pressed={tags.includes(tag.id)}
              onClick={() => setTags(toggleTag(tags, tag.id))}
            >
              {tag.label}
            </button>
          ))}
        </div>
        <div className="form-group">
          <label className="form-label" htmlFor="group-note">Recado</label>
          <input
            id="group-note"
            className="form-input"
            maxLength={120}
            autoComplete="off"
            placeholder="Ex.: enjoa, cadeirante, primeira poltrona"
            value={note}
            onChange={(event) => setNote(event.target.value)}
          />
        </div>

        {!isNew && (
          <div className="group-links">
            {started.length > 1 && (
              <button
                type="button"
                className="table-link"
                disabled={saving}
                onClick={() => onSave({ id: group.id, seat_ids: [], removed_ids: started, tags: [], note: '' })}
              >
                Não viajam juntos
              </button>
            )}
            {group.id && (
              <button type="button" className="table-link" disabled={saving} onClick={() => onReset(group.id)}>
                Apagar o que marquei e voltar à sugestão
              </button>
            )}
          </div>
        )}
        {error && (
          <div className="feedback-warning" role="alert">
            <strong>{error}</strong>
          </div>
        )}
        <div className="confirm-dialog__actions">
          <button type="button" className="btn btn-secondary" onClick={onClose} disabled={saving}>
            Cancelar
          </button>
          <button type="submit" className="btn btn-primary" disabled={saving || (isNew && picked.length === 0)}>
            {saving ? 'Salvando...' : 'Salvar'}
          </button>
        </div>
      </form>
    </div>
    </DialogPortal>
  );
}

function countLabel(groups) {
  const together = groups.filter((group) => group.seats.length > 1).length;
  const alone = groups.length - together;
  return [
    together > 0 && `${together} ${together === 1 ? 'grupo' : 'grupos'}`,
    alone > 0 && `${alone} ${alone === 1 ? 'lugar' : 'lugares'}`,
  ].filter(Boolean).join(' + ') || 'Nenhum';
}

/** Quadro vivo: refaz os grupos sempre que a lista de passageiros muda. */
export default function TravelGroups({ tripId, passengers, onSeats }) {
  const [saved, setSaved] = useState(null);
  const [editing, setEditing] = useState(null);
  const [expanded, setExpanded] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    let active = true;
    api.getTripGroups(tripId).then(({ data, error: loadError }) => {
      if (!active) return;
      if (loadError) setError(loadError.message);
      else setSaved(data.groups);
    });
    return () => {
      active = false;
    };
  }, [tripId]);

  const groups = useMemo(() => (saved ? buildTravelGroups(passengers, saved) : []), [passengers, saved]);
  const going = passengers.filter((seat) => !seat.is_cancelled);
  const apart = going.filter((seat) => seat.group_id === '').length;

  const send = async (call) => {
    setSaving(true);
    setError(null);
    const { data, error: saveError } = await call();
    setSaving(false);
    if (saveError) {
      setError(saveError.message);
      return;
    }
    setSaved(data.groups);
    onSeats(data.seats);
    setEditing(null);
  };

  const save = (payload) => {
    const before = editing.seats.map((seat) => seat.id);
    const same =
      payload.seat_ids.length === before.length &&
      payload.seat_ids.every((id) => before.includes(id)) &&
      payload.note.trim() === editing.note &&
      [...payload.tags].sort().join() === [...editing.tags].sort().join();
    // Salvar sem mudar nada não transforma a sugestão em escolha.
    if (same) setEditing(null);
    else send(() => api.saveTripGroup(tripId, payload));
  };

  const open = (group) => {
    setError(null);
    setEditing(group);
  };

  return (
    <div className="panel trip-notes travel-groups">
      <h2 className="travel-groups__title">
        <button
          type="button"
          className="travel-groups__toggle"
          aria-expanded={expanded}
          aria-controls="travel-groups-body"
          onClick={() => setExpanded((value) => !value)}
        >
          <Users size={18} aria-hidden />
          <span>Quem viaja junto</span>
          <small>{saved ? countLabel(groups) : ''}</small>
          <ChevronDown size={24} aria-hidden />
        </button>
      </h2>
      {error && !editing && (
        <div className="feedback-warning" role="alert">
          <strong>{error}</strong>
        </div>
      )}
      <div id="travel-groups-body" className="travel-groups__body" hidden={!expanded}>
        <button
          type="button"
          className="btn btn-secondary"
          disabled={!saved || going.length === 0}
          onClick={() => open({ id: null, key: 'new', seats: [], tags: [], note: '' })}
        >
          <Plus size={18} aria-hidden />
          Novo grupo ou lugar
        </button>
      <p className="trip-notes__hint">
        O app junta quem tem o mesmo telefone ou documento e se atualiza sozinho. O que você mudar fica valendo.
      </p>
      {saved && groups.length === 0 && <p>Ninguém com telefone ou documento igual nesta viagem.</p>}
      {groups.length > 0 && (
        <ul className="travel-groups__list">
          {groups.map((group) => {
            const wish = seatWish(group);
            return (
              <li key={group.key}>
                <div>
                  <strong>{group.seats.map((seat) => seat.name).join(' + ')}</strong>
                  {wish && <span className="travel-groups__wish">{wish}</span>}
                  <span className="travel-groups__reason">
                    {group.reason}
                    {group.repeatedName && '. Nome repetido: confira em Pessoas, Juntar repetidos'}
                  </span>
                </div>
                <button
                  type="button"
                  className="btn btn-secondary"
                  aria-label={`Mudar o grupo de ${group.seats[0].name}`}
                  onClick={() => open(group)}
                >
                  <Pencil size={16} aria-hidden />
                  Mudar
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {apart > 0 && (
        <p className="trip-notes__hint">
          {apart === 1 ? '1 pessoa separada por você. ' : `${apart} pessoas separadas por você. `}
          <button type="button" className="table-link" disabled={saving} onClick={() => send(() => api.resetTripGroup(tripId))}>
            Voltar à sugestão
          </button>
        </p>
      )}
      </div>
      {editing && (
        <GroupDialog
          group={editing}
          passengers={going}
          groups={groups}
          saving={saving}
          error={error}
          onClose={() => setEditing(null)}
          onSave={save}
          onReset={(id) => send(() => api.resetTripGroup(tripId, id))}
        />
      )}
    </div>
  );
}
