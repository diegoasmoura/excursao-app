import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Ban, RotateCcw, Save, StickyNote, Trash2, UserPlus } from 'lucide-react';
import { useConfirm } from '../context/ConfirmContext';
import { api } from '../lib/api';
import { matchesSearch, placeKey, referenceForRoute, routeKey } from '../lib/format';
import { formatPassengerPhone, inferDocType } from '../lib/passengerDisplay';
import { attendanceInfo, seatAttendance } from '../lib/attendance';
import DocumentCell from './DocumentCell';
import NotesEditor from './NotesEditor';
import OccupancyMeter from './OccupancyMeter';
import PassengerTable from './PassengerTable';
import { PaymentDialog, StatusDialog, WhatsappDialog } from './SeatDialogs';
import { useLayout } from '../context/LayoutContext';
import { confirmationMessage, passengerWhatsappUrl } from '../lib/tripPdf';
import DialogPortal from './DialogPortal';
import PersonForm, { emptyPersonForm } from './PersonForm';
import TravelGroups from './TravelGroups';
import TripHighlights from './TripHighlights';

export default function TripDetails({
  trip,
  highlightPersonId,
  alert,
  onBack,
  leaveGuard,
  onPassengersChange,
  onCancelTrip,
  onRestoreTrip,
  onDeleteTrip,
}) {
  const confirm = useConfirm();
  const [current, setCurrent] = useState(trip);
  const [passengers, setPassengers] = useState([]);
  const [people, setPeople] = useState([]);
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState(null);
  const [query, setQuery] = useState('');
  const [draft, setDraft] = useState(null);
  const [saving, setSaving] = useState(false);
  const addingRef = useRef(false);
  // O texto mora no editor; aqui fica só o que precisa para saber se mudou.
  // Guardar em ref evita redesenhar a tabela de pessoas a cada tecla.
  const notesRef = useRef(trip.notes ?? '');
  const savedNotesRef = useRef(trip.notes ?? '');
  const [notesDirty, setNotesDirty] = useState(false);
  const [savingNotes, setSavingNotes] = useState(false);
  const cancelled = current.status === 'cancelled';

  const handleNotesReady = useCallback((html) => {
    notesRef.current = html;
    savedNotesRef.current = html;
    setNotesDirty(false);
  }, []);

  const handleNotesChange = useCallback((html) => {
    notesRef.current = html;
    const dirty = html !== savedNotesRef.current;
    setNotesDirty((current2) => (current2 === dirty ? current2 : dirty));
  }, []);

  const showFeedback = (type, text) => {
    setFeedback({ type, text });
    setTimeout(() => setFeedback(null), 3000);
  };

  useEffect(() => {
    let active = true;
    Promise.all([api.getPassengers(current.id), api.getPeople()]).then(([seats, directory]) => {
      if (!active) return;
      if (!seats.error) setPassengers(seats.data ?? []);
      if (!directory.error) setPeople(directory.data ?? []);
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, [current.id]);

  const taken = useMemo(() => new Set(passengers.map((seat) => seat.person_id)), [passengers]);
  const term = query.trim();
  const passengerMatches = useMemo(() => {
    if (!term) return passengers;
    return passengers.filter((seat) =>
      matchesSearch([seat.name, seat.phone, seat.rg], term),
    );
  }, [passengers, term]);
  const matches = useMemo(() => {
    if (!term) return [];
    return people
      .filter((person) => !taken.has(person.id))
      .filter((person) =>
        matchesSearch([person.name, person.phone, person.rg], term),
      )
      .slice(0, 8);
  }, [people, term, taken]);
  const showDirectory = Boolean(term && passengerMatches.length === 0);

  const addExisting = async (person) => {
    if (addingRef.current) return; // toque duplo não coloca duas vezes
    addingRef.current = true;
    const { data, error } = await api.addPassenger(current.id, { person_id: person.id, is_paid: false });
    addingRef.current = false;
    if (error) {
      showFeedback('warning', error.message);
      return;
    }
    setPassengers((list) => [...list, data]);
    setQuery('');
    showFeedback('success', `${person.name} entrou nesta viagem.`);
  };

  const applyGroups = (seats) => {
    const groupOf = new Map(seats.map((seat) => [seat.id, seat.group_id]));
    setPassengers((list) => list.map((seat) => (groupOf.has(seat.id) ? { ...seat, group_id: groupOf.get(seat.id) } : seat)));
  };

  const startCreate = (name = '') => {
    setDraft({ ...emptyPersonForm, name, id: null });
  };

  const startEdit = (seat) => {
    setQuery('');
    setDraft({
      id: seat.person_id,
      name: seat.name || '',
      phone: seat.phone || '',
      rg: seat.rg || '',
      doc_type: seat.doc_type || inferDocType(seat.rg),
      reference_point: seat.reference_point || '',
      reference_point_back: seat.reference_point_back || '',
    });
  };

  const savePerson = async (event) => {
    event.preventDefault();
    setSaving(true);
    const payload = {
      name: draft.name,
      phone: draft.phone,
      rg: draft.rg,
      doc_type: draft.doc_type,
      reference_point: draft.reference_point,
      reference_point_back: draft.reference_point_back,
      distinct_from: draft.distinctFrom ?? [],
    };

    if (draft.picked && draft.id) {
      const { error } = await api.addPassenger(current.id, { person_id: draft.id, is_paid: false });
      setSaving(false);
      if (error) {
        showFeedback('warning', error.message);
        return;
      }
      const seats = await api.getPassengers(current.id);
      if (!seats.error) setPassengers(seats.data ?? []);
      setDraft(null);
      setQuery('');
      showFeedback('success', `${draft.name} entrou nesta viagem.`);
      return;
    }

    if (draft.id) {
      const { data, error } = await api.updatePerson(draft.id, payload);
      setSaving(false);
      if (error) {
        showFeedback('warning', error.message);
        return;
      }
      setPeople((list) => list.map((person) => (person.id === data.id ? { ...person, ...data } : person)));
      setPassengers((list) =>
        list.map((seat) =>
          seat.person_id === data.id
            ? {
                ...seat,
                name: data.name,
                phone: data.phone,
                rg: data.rg,
                doc_type: data.doc_type,
                reference_point: data.reference_point,
                reference_point_back: data.reference_point_back,
              }
            : seat,
        ),
      );
      setDraft(null);
      showFeedback('success', 'Dados da pessoa atualizados.');
      return;
    }

    const { data, error } = await api.addPassenger(current.id, { ...payload, is_paid: false });
    setSaving(false);
    if (error) {
      showFeedback('warning', error.message);
      return;
    }
    setPassengers((list) => [...list, data]);
    setPeople((list) => [...list, {
      id: data.person_id,
      name: data.name,
      phone: data.phone,
      rg: data.rg,
      doc_type: data.doc_type,
      reference_point: data.reference_point,
      reference_point_back: data.reference_point_back,
    }]);
    setDraft(null);
    setQuery('');
    showFeedback('success', 'Pessoa cadastrada e colocada nesta viagem.');
  };

  // Status e Pagamento abrem um popup: um toque sem querer não muda nada.
  const [statusDialog, setStatusDialog] = useState(null);
  const [paymentDialog, setPaymentDialog] = useState(null);
  const [whatsappDialog, setWhatsappDialog] = useState(null);
  const layout = useLayout();

  const openWhatsapp = (seat, mode) => {
    setWhatsappDialog(null);
    const url = passengerWhatsappUrl(seat.phone, {
      inBrowser: layout === 'desktop',
      text: mode === 'confirm' ? confirmationMessage(current) : '',
    });
    if (!url) return;
    const chat = window.open(url, '_blank');
    if (!chat) window.location.assign(url);
  };

  const setPaid = async (seat, next) => {
    setPaymentDialog(null);
    const { error } = await api.setPassengerPayment(seat.id, next);
    if (error) {
      showFeedback('warning', error.message);
      return;
    }
    setPassengers((list) => list.map((item) => (item.id === seat.id ? { ...item, is_paid: next } : item)));
  };

  // A tela muda na hora e os pedidos ao servidor vão em fila, um por vez.
  const passengersRef = useRef(passengers);
  passengersRef.current = passengers;
  const attendanceQueue = useRef(Promise.resolve());

  const setAttendance = (ids, value) => {
    const change = (list) =>
      list.map((item) =>
        ids.includes(item.id) ? { ...item, attendance: value, is_cancelled: value === 'cancelado' } : item,
      );
    setPassengers(change);
    passengersRef.current = change(passengersRef.current);
    for (const id of ids) {
      attendanceQueue.current = attendanceQueue.current.then(async () => {
        const { error } = await api.setPassengerAttendance(id, value);
        if (!error) return;
        showFeedback('warning', error.message);
        // Deu errado: volta a lista para o que está no servidor.
        const seats = await api.getPassengers(current.id);
        if (!seats.error) setPassengers(seats.data ?? []);
      });
    }
  };

  const applyAttendance = (ids, value) => {
    setStatusDialog(null);
    setAttendance(ids, value);
    if (ids.length > 1) showFeedback('success', `${ids.length} pessoas passaram para ${attendanceInfo(value).label}.`);
  };

  const toggleFlag = async (seat) => {
    const next = !seat.is_flagged;
    const { error } = await api.setPassengerFlagged(seat.id, next);
    if (error) {
      showFeedback('warning', error.message);
      return;
    }
    setPassengers((list) => list.map((item) => (item.id === seat.id ? { ...item, is_flagged: next } : item)));
  };

  const removeSeat = async (seat) => {
    const ok = await confirm({
      title: 'Tirar desta viagem',
      message: `Tirar ${seat.name} desta viagem? A pessoa continua na lista geral.`,
      confirmLabel: 'Tirar',
    });
    if (!ok) return;
    const { error } = await api.deletePassenger(seat.id);
    if (error) {
      showFeedback('warning', error.message);
      return;
    }
    setPassengers((list) => list.filter((item) => item.id !== seat.id));
  };

  const saveNotes = async () => {
    if (!notesDirty || savingNotes) return;
    const sent = notesRef.current;
    setSavingNotes(true);
    const { data, error } = await api.saveTripNotes(current.id, sent);
    setSavingNotes(false);
    if (error) {
      showFeedback('warning', error.message);
      return;
    }
    const stored = data?.notes ?? sent;
    savedNotesRef.current = stored;
    // Se o pai continuou escrevendo enquanto gravava, continua como "Falta gravar".
    setNotesDirty(notesRef.current !== stored);
    if (data) setCurrent((value) => ({ ...value, ...data }));
    showFeedback('success', 'Anotações gravadas.');
  };

  /** Devolve true se pode sair da viagem. */
  const askLeave = () =>
    confirm({
      title: 'Anotações sem gravar',
      message: 'Você escreveu e ainda não gravou. Se sair agora, este texto se perde.',
      confirmLabel: 'Sair sem gravar',
      cancelLabel: 'Ficar e gravar',
    });

  // o voltar do celular também pergunta antes de perder o texto
  useEffect(() => {
    if (!leaveGuard) return undefined;
    leaveGuard.current = notesDirty ? askLeave : null;
    return () => {
      leaveGuard.current = null;
    };
  }, [notesDirty]);

  const handleBack = async () => {
    if (notesDirty && !(await askLeave())) return;
    onBack();
  };

  const handleCancelTrip = async () => {
    const updated = await onCancelTrip?.(current);
    if (updated) setCurrent(updated);
  };

  const handleRestoreTrip = async () => {
    const updated = await onRestoreTrip?.(current);
    if (updated) setCurrent(updated);
  };

  const going = passengers.filter((seat) => !seat.is_cancelled);
  // N. de cada lugar, igual ao da tabela: só quem não está Cancelado é numerado.
  const seatNumbers = useMemo(() => {
    const map = {};
    let count = 0;
    for (const seat of passengers) {
      if (!seat.is_cancelled) {
        count += 1;
        map[seat.id] = count;
      }
    }
    return map;
  }, [passengers]);
  const dropped = passengers.length - going.length;
  const paid = going.filter((seat) => seat.is_paid).length;
  const confirmed = going.filter((seat) => seatAttendance(seat) === 'confirmado').length;
  const reserved = going.filter((seat) => seatAttendance(seat) === 'reserva').length;
  const noAnswer = going.filter((seat) => seatAttendance(seat) === 'sem_resposta').length;

  useEffect(() => {
    if (loading) return;
    onPassengersChange?.(current.id, going.length, paid, dropped);
  }, [loading, current.id, going.length, paid, dropped, onPassengersChange]);

  return (
    <div className="page-container page-container--trip">
      <div className={`trip-toolbar trip-toolbar--${placeKey(current.origin)} ${cancelled ? 'trip-toolbar--cancelled' : ''}`}>
        <div className="trip-toolbar__line">
          <button type="button" className="btn btn-secondary trip-toolbar__back" onClick={handleBack} title="Voltar" aria-label="Voltar">
            <ArrowLeft size={18} aria-hidden />
            <span className="trip-toolbar__back-label">Voltar</span>
          </button>
          <TripHighlights
            origin={current.origin}
            destination={current.destination}
            tripDate={current.trip_date}
            size="lg"
          />
        </div>
        <div className="trip-toolbar__meta">
          <div className="trip-toolbar__occupancy">
            <span>Vagas</span>
            <OccupancyMeter
              count={going.length}
              capacity={current.capacity}
              label={`Vagas ${going.length} de ${current.capacity}`}
            />
          </div>
          <span className="trip-toolbar__paid">{paid} pagos</span>
          {/* Os quatro sempre aparecem, mesmo com zero, para o topo não mudar de tamanho a cada toque.
              Sempre abreviados e com largura fixa: trocar um status não mexe em nada na tela. */}
          <div className="trip-toolbar__statuses">
            {[
              ['confirmado', confirmed, confirmed === 1 ? 'confirmado' : 'confirmados'],
              ['reserva', reserved, reserved === 1 ? 'reserva' : 'reservas'],
              ['sem_resposta', noAnswer, 'sem resposta'],
              ['cancelado', dropped, dropped === 1 ? 'cancelado' : 'cancelados'],
            ].map(([id, count, words]) => (
              <span
                key={id}
                className={`trip-toolbar__status trip-toolbar__status--${id}`}
                title={`${count} ${words}`}
              >
                {count} {attendanceInfo(id).short}
              </span>
            ))}
          </div>
        </div>
        <div className="trip-toolbar__actions">
          {cancelled ? (
            <>
              <button type="button" className="btn btn-primary" onClick={handleRestoreTrip}>
                <RotateCcw size={18} color="#fff" aria-hidden />
                Voltar viagem
              </button>
              <button type="button" className="btn btn-danger" onClick={() => onDeleteTrip?.(current)}>
                <Trash2 size={18} color="#fff" aria-hidden />
                Excluir de vez
              </button>
            </>
          ) : (
            <button type="button" className="btn btn-secondary btn-cancel-trip" onClick={handleCancelTrip}>
              <Ban size={18} aria-hidden />
              Cancelar viagem
            </button>
          )}
        </div>
      </div>

      {alert && (
        <div className="feedback-warning">
          <strong>{alert}</strong>
        </div>
      )}

      {cancelled && (
        <div className="feedback-warning">
          <strong>Esta viagem está cancelada.</strong> As pessoas continuam na lista e ninguém conta na lotação.
          Use <strong>Voltar viagem</strong> para desfazer.
        </div>
      )}

      {feedback && (
        <div
          className={`trip-feedback-toast ${feedback.type === 'success' ? 'feedback-success' : 'feedback-warning'}`}
          role="status"
        >
          <strong>{feedback.text}</strong>
        </div>
      )}

      <div className="panel trip-workspace">
        <div className="trip-workspace__search-head">
          <h2>Pessoas nesta viagem</h2>
          <button type="button" className="btn btn-primary" onClick={() => startCreate()}>
            <UserPlus size={18} color="#fff" aria-hidden />
            Nova pessoa
          </button>
        </div>

        <input
          className="form-input filter-input"
          placeholder="Buscar nesta viagem"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />

        {showDirectory && (
          <div className="people-pick">
            <div className="grid-table-wrap">
              <table className="grid-table people-pick-table">
                <thead>
                  <tr>
                    <th>Nome</th>
                    <th>Telefone</th>
                    <th>Tipo</th>
                    <th>Número</th>
                    <th className={routeKey(current.origin, current.destination) === 'pirapora-uberlandia' ? 'route-back' : 'route-going'}>Ref.</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {matches.map((person) => (
                    <tr key={person.id} className="is-clickable" onClick={() => addExisting(person)}>
                      <td className="name-cell">{person.name}</td>
                      <td>{formatPassengerPhone(person.phone)}</td>
                      <td>
                        <DocumentCell rg={person.rg} docType={person.doc_type} part="type" />
                      </td>
                      <td>
                        <DocumentCell rg={person.rg} docType={person.doc_type} part="number" />
                      </td>
                      <td className={routeKey(current.origin, current.destination) === 'pirapora-uberlandia' ? 'route-back' : 'route-going'}>{referenceForRoute(person, current.origin, current.destination) || '—'}</td>
                      <td>
                        <button
                          type="button"
                          className="table-link"
                          onClick={(event) => {
                            event.stopPropagation(); // a linha também coloca
                            addExisting(person);
                          }}
                        >
                          Colocar
                        </button>
                      </td>
                    </tr>
                  ))}
                  {matches.length === 0 && (
                    <tr className="is-clickable" onClick={() => startCreate(query.trim())}>
                      <td colSpan={6}>Cadastrar e colocar “{query.trim()}”</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {loading ? (
          <p>Carregando...</p>
        ) : passengers.length === 0 && !term ? (
          <p style={{ color: 'var(--color-gray-dark)' }}>Ninguém nesta viagem ainda.</p>
        ) : passengers.length > 0 && !showDirectory ? (
          <>
            <PassengerTable
              passengers={passengerMatches}
              origin={current.origin}
              destination={current.destination}
              orderSource={passengers}
              highlightPersonId={highlightPersonId}
              onTogglePaid={(seat) => setPaymentDialog(seat.id)}
              onCycleAttendance={(seat) => setStatusDialog(seat.id)}
              onOpenWhatsapp={(seat) => setWhatsappDialog(seat.id)}
              onToggleFlag={toggleFlag}
              onRemove={removeSeat}
              onEdit={startEdit}
            />
            <p className="trip-people-note">
              Toque no <strong>Status</strong> ou no <strong>Pagamento</strong> para escolher; nada muda sem confirmar.
              O PDF imprime só quem está <strong>Confirmado</strong>. Cancelado fica em cinza e libera a vaga.
            </p>
          </>
        ) : null}
      </div>

      {statusDialog && passengers.some((seat) => seat.id === statusDialog) && (
        <StatusDialog
          seat={passengers.find((seat) => seat.id === statusDialog)}
          number={seatNumbers[statusDialog]}
          passengers={passengers}
          numbers={seatNumbers}
          onApply={applyAttendance}
          onClose={() => setStatusDialog(null)}
        />
      )}

      {paymentDialog && passengers.some((seat) => seat.id === paymentDialog) && (
        <PaymentDialog
          seat={passengers.find((seat) => seat.id === paymentDialog)}
          number={seatNumbers[paymentDialog]}
          onApply={(next) => setPaid(passengers.find((seat) => seat.id === paymentDialog), next)}
          onClose={() => setPaymentDialog(null)}
        />
      )}

      {whatsappDialog && passengers.some((seat) => seat.id === whatsappDialog) && (
        <WhatsappDialog
          seat={passengers.find((seat) => seat.id === whatsappDialog)}
          number={seatNumbers[whatsappDialog]}
          passengers={passengers}
          numbers={seatNumbers}
          onOpen={(mode) => openWhatsapp(passengers.find((seat) => seat.id === whatsappDialog), mode)}
          onClose={() => setWhatsappDialog(null)}
        />
      )}

      {!loading && <TravelGroups tripId={current.id} passengers={passengers} onSeats={applyGroups} />}

      <div className="panel trip-notes">
        <div className="trip-notes__head">
          <h2>
            <StickyNote size={18} aria-hidden />
            Anotações desta viagem
          </h2>
          <span className={`trip-notes__status ${notesDirty ? 'is-dirty' : ''}`}>
            {savingNotes ? 'Gravando…' : notesDirty ? 'Falta gravar' : 'Gravado'}
          </span>
        </div>
        <p className="trip-notes__hint">
          Escreva o que precisar lembrar desta viagem. Dá para pôr título, negrito, itálico, sublinhado,
          lista, realce e cor. Cada viagem tem o seu próprio texto.
        </p>
        <NotesEditor
          initialHtml={trip.notes ?? ''}
          onChange={handleNotesChange}
          onReady={handleNotesReady}
          placeholder="Ex.: João paga no dia. Levar 2 caixas de água. Saída às 6h na praça."
        />
        <div className="trip-notes__actions">
          <button
            type="button"
            className="btn btn-primary"
            onClick={saveNotes}
            disabled={!notesDirty || savingNotes}
          >
            <Save size={18} color="#fff" aria-hidden />
            Salvar anotações
          </button>
        </div>
      </div>

      {draft && (
        <DialogPortal onClose={() => setDraft(null)}>
        <div className="confirm-overlay" onClick={() => setDraft(null)}>
          <form
            className="confirm-dialog confirm-dialog--wide"
            onClick={(event) => event.stopPropagation()}
            onSubmit={savePerson}
          >
            <h2>
              {draft.picked ? 'Pessoa já cadastrada' : draft.id ? 'Editar pessoa' : 'Nova pessoa'}
            </h2>
            <p>
              {draft.picked
                ? 'Confira o telefone e toque em Colocar nesta viagem.'
                : draft.id
                  ? 'Os dados valem para todas as viagens desta pessoa.'
                  : 'A pessoa entra na lista geral e nesta viagem.'}
            </p>
            <PersonForm
              value={draft}
              onChange={setDraft}
              onCancel={() => setDraft(null)}
              submitLabel={draft.picked ? 'Colocar nesta viagem' : draft.id ? 'Salvar' : 'Cadastrar e colocar'}
              saving={saving}
              people={people}
              takenIds={taken}
            />
          </form>
        </div>
        </DialogPortal>
      )}
    </div>
  );
}
