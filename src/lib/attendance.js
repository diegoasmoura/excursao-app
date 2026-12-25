import { CircleCheck, CircleX, Clock, PhoneMissed } from 'lucide-react';

/**
 * Status do lugar na viagem, na ordem do toque:
 * Reserva → Confirmado → Sem resposta → Cancelado → Reserva.
 * Só Cancelado libera a vaga. Só Confirmado sai no PDF.
 */
export const ATTENDANCE = [
  { id: 'reserva', label: 'Reserva', short: 'Reserva', icon: Clock },
  { id: 'confirmado', label: 'Confirmado', short: 'Confirm.', icon: CircleCheck },
  { id: 'sem_resposta', label: 'Sem resposta', short: 'S/ resp.', icon: PhoneMissed },
  { id: 'cancelado', label: 'Cancelado', short: 'Cancel.', icon: CircleX },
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
