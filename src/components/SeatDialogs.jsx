import { useState } from 'react';
import { CircleDollarSign, Hourglass, MessageCircle, MessageCircleQuestion } from 'lucide-react';
import DialogPortal from './DialogPortal';
import { ATTENDANCE, attendanceInfo, phoneKey, seatAttendance } from '../lib/attendance';
import { formatPassengerPhone } from '../lib/passengerDisplay';

/** Quem está sendo tratado: nome, N. e telefone, para não mexer na pessoa errada. */
function SeatHeader({ title, seat, number }) {
  const phone = formatPassengerPhone(seat.phone);
  return (
    <>
      <h2 id="seat-dialog-title">{title}</h2>
      <div className="seat-dialog__who">
        <strong className="seat-dialog__name">{seat.name || 'Sem nome'}</strong>
        <span>
          N. <strong>{number ?? '—'}</strong>
          <span aria-hidden> · </span>
          Telefone <strong>{phone || 'sem telefone'}</strong>
        </span>
      </div>
    </>
  );
}

/**
 * Molde dos dois popups: escolher só marca; nada muda até tocar em Salvar.
 * Cancelar, o X, o Esc, tocar fora e o voltar do celular fecham sem mudar nada.
 */
function DialogFrame({ onClose, onSave, canSave, saveLabel = 'Salvar', children }) {
  return (
    <DialogPortal onClose={onClose}>
      <div className="confirm-overlay" onClick={onClose}>
        <form
          className="confirm-dialog seat-dialog"
          role="dialog"
          aria-modal="true"
          aria-labelledby="seat-dialog-title"
          onClick={(event) => event.stopPropagation()}
          onSubmit={(event) => {
            event.preventDefault();
            if (canSave) onSave();
          }}
        >
          {children}
          <div className="confirm-dialog__actions">
            <button type="button" className="btn btn-secondary" onClick={onClose}>
              Cancelar
            </button>
            <button type="submit" className="btn btn-primary" disabled={!canSave}>
              {saveLabel}
            </button>
          </div>
        </form>
      </div>
    </DialogPortal>
  );
}

function Choice({ name, className, icon: Icon, label, checked, isCurrent, onSelect }) {
  return (
    <label className={`seat-choice seat-choice--${className} ${checked ? 'is-checked' : ''}`}>
      <input type="radio" name={name} checked={checked} onChange={onSelect} />
      <span className="seat-choice__dot" aria-hidden />
      <Icon size={20} aria-hidden />
      <span>{label}</span>
      {isCurrent && <span className="seat-choice__tag">atual</span>}
    </label>
  );
}

export function StatusDialog({ seat, number, passengers, numbers, onApply, onClose }) {
  const current = seatAttendance(seat);
  const [choice, setChoice] = useState(current);
  const [alsoIds, setAlsoIds] = useState([]);
  const key = phoneKey(seat.phone);
  const family = key
    ? passengers.filter((item) => item.id !== seat.id && phoneKey(item.phone) === key)
    : [];

  // Salvar só acende quando algo vai mudar de verdade.
  const changesSelf = choice !== current;
  const changesFamily = alsoIds.some((id) => seatAttendance(family.find((item) => item.id === id)) !== choice);
  const canSave = changesSelf || changesFamily;

  const toggleAlso = (id) =>
    setAlsoIds((list) => (list.includes(id) ? list.filter((item) => item !== id) : [...list, id]));

  return (
    <DialogFrame onClose={onClose} canSave={canSave} onSave={() => onApply([seat.id, ...alsoIds], choice)}>
      <SeatHeader title="Status" seat={seat} number={number} />
      <div className="seat-dialog__choices" role="radiogroup" aria-label="Status">
        {ATTENDANCE.map((item) => (
          <Choice
            key={item.id}
            name="seat-status"
            className={item.id}
            icon={item.icon}
            label={item.label}
            checked={choice === item.id}
            isCurrent={current === item.id}
            onSelect={() => setChoice(item.id)}
          />
        ))}
      </div>

      {family.length > 0 && (
        <fieldset className="seat-dialog__family">
          <legend>
            Mesmo telefone. Mudar também para <strong>{attendanceInfo(choice).label}</strong>:
          </legend>
          {family.map((item) => (
            <label key={item.id} className="seat-dialog__family-row">
              <input type="checkbox" checked={alsoIds.includes(item.id)} onChange={() => toggleAlso(item.id)} />
              <span className="seat-dialog__family-number">N. {numbers[item.id] ?? '—'}</span>
              <span className="seat-dialog__family-name">{item.name || 'Sem nome'}</span>
              <span className="seat-dialog__family-status">{attendanceInfo(seatAttendance(item)).short}</span>
            </label>
          ))}
        </fieldset>
      )}
    </DialogFrame>
  );
}

const PAYMENT = [
  { id: true, label: 'Pago', className: 'paid', icon: CircleDollarSign },
  { id: false, label: 'Pendente', className: 'pending', icon: Hourglass },
];

export function PaymentDialog({ seat, number, onApply, onClose }) {
  const current = Boolean(seat.is_paid);
  const [choice, setChoice] = useState(current);
  return (
    <DialogFrame onClose={onClose} canSave={choice !== current} onSave={() => onApply(choice)}>
      <SeatHeader title="Pagamento" seat={seat} number={number} />
      {seat.is_cancelled && <p>Está Cancelado: o pagamento não entra na conta.</p>}
      <div className="seat-dialog__choices" role="radiogroup" aria-label="Pagamento">
        {PAYMENT.map((item) => (
          <Choice
            key={item.label}
            name="seat-payment"
            className={item.className}
            icon={item.icon}
            label={item.label}
            checked={choice === item.id}
            isCurrent={current === item.id}
            onSelect={() => setChoice(item.id)}
          />
        ))}
      </div>
    </DialogFrame>
  );
}

const WHATSAPP_MODES = [
  {
    id: 'confirm',
    label: 'Pedir confirmação',
    hint: 'Abre com a mensagem pronta, sem o nome.',
    className: 'confirmado',
    icon: MessageCircleQuestion,
  },
  {
    id: 'free',
    label: 'Conversa livre',
    hint: 'Abre a conversa em branco.',
    className: 'reserva',
    icon: MessageCircle,
  },
];

/** WhatsApp: escolher o tipo de mensagem e só então abrir. Cancelar não abre nada. */
export function WhatsappDialog({ seat, number, passengers, numbers, onOpen, onClose }) {
  const [mode, setMode] = useState(null);
  const key = phoneKey(seat.phone);
  const family = key
    ? passengers.filter((item) => item.id !== seat.id && phoneKey(item.phone) === key)
    : [];
  return (
    <DialogFrame onClose={onClose} canSave={Boolean(mode)} saveLabel="Abrir WhatsApp" onSave={() => onOpen(mode)}>
      <SeatHeader title="WhatsApp" seat={seat} number={number} />
      {family.length > 0 && (
        <p className="seat-dialog__note">
          Também usa{family.length === 1 ? '' : 'm'} este número:{' '}
          {family.map((item, index) => (
            <span key={item.id}>
              {index > 0 && (index === family.length - 1 ? ' e ' : ', ')}
              <strong>N. {numbers[item.id] ?? '—'}</strong> {item.name || 'Sem nome'}
            </span>
          ))}
          .
        </p>
      )}
      <div className="seat-dialog__choices" role="radiogroup" aria-label="Tipo de mensagem">
        {WHATSAPP_MODES.map((item) => (
          <Choice
            key={item.id}
            name="seat-whatsapp"
            className={item.className}
            icon={item.icon}
            label={
              <span className="seat-choice__text">
                {item.label}
                <small>{item.hint}</small>
              </span>
            }
            checked={mode === item.id}
            onSelect={() => setMode(item.id)}
          />
        ))}
      </div>
    </DialogFrame>
  );
}
