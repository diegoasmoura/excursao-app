import { CircleCheck, CircleX, Clock, PhoneMissed } from 'lucide-react';

/**
 * Status do lugar na viagem, na ordem do toque:
 * Reserva → Confirmado → Sem resposta → Cancelado → Reserva.
 * Só Cancelado libera a vaga. No PDF sai Confirmado e, se o pai escolher, também Reserva.
 */
export const ATTENDANCE = [
  { id: 'reserva', label: 'Reserva', short: 'Res.', icon: Clock },
  { id: 'confirmado', label: 'Confirmado', short: 'Conf.', icon: CircleCheck },
  { id: 'sem_resposta', label: 'Sem resposta', short: 'S/R', icon: PhoneMissed },
  { id: 'cancelado', label: 'Cancelado', short: 'Canc.', icon: CircleX },
];

export function seatAttendance(seat) {
  if (ATTENDANCE.some((item) => item.id === seat?.attendance)) return seat.attendance;
  return seat?.is_cancelled ? 'cancelado' : 'reserva';
}

export function attendanceInfo(id) {
  return ATTENDANCE.find((item) => item.id === id) ?? ATTENDANCE[0];
}

export function nextAttendance(id) {
  const index = ATTENDANCE.findIndex((item) => item.id === id);
  return ATTENDANCE[(index + 1) % ATTENDANCE.length].id;
}

export function isConfirmed(seat) {
  return seatAttendance(seat) === 'confirmado';
}

/**
 * Telefone para comparar: só dígitos, sem o 55 do Brasil e sem o 0 da operadora.
 * Vazio quando é curto demais ou repetido (00000000), para não juntar quem não tem telefone.
 */
export function phoneKey(phone) {
  let digits = String(phone || '').replace(/\D/g, '');
  if (digits.length >= 12 && digits.startsWith('55')) digits = digits.slice(2);
  digits = digits.replace(/^0+/, '');
  if (digits.length < 10 || /^(.)\1*$/.test(digits)) return '';
  return digits;
}
