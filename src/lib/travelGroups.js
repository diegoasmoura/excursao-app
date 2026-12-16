import { foldText } from './format';
import { digitsOnly, documentKey } from './passengerDisplay';

/** Pedidos de lugar. Os da mesma `set` se excluem: ou na frente, ou no fundo. */
export const SEAT_TAGS = [
  { id: 'frente', label: 'Na frente', set: 'depth' },
  { id: 'fundo', label: 'No fundo', set: 'depth' },
  { id: 'motorista', label: 'Lado do motorista', set: 'side' },
  { id: 'contrario', label: 'Lado contrário do motorista', set: 'side' },
  { id: 'janela', label: 'Janela', set: 'window' },
  { id: 'banheiro', label: 'Próximo ao banheiro', set: 'toilet' },
];

export function toggleTag(tags, id) {
  if (tags.includes(id)) return tags.filter((tag) => tag !== id);
  const { set } = SEAT_TAGS.find((tag) => tag.id === id);
  return [...tags.filter((tag) => SEAT_TAGS.find((item) => item.id === tag)?.set !== set), id];
}

export function seatWish(group) {
  return [...SEAT_TAGS.filter((tag) => group.tags.includes(tag.id)).map((tag) => tag.label), group.note]
    .filter(Boolean)
    .join(', ');
}

/** Tem que bater com contactKeys de trip-groups.cjs. */
function contactKeys(person) {
  const phone = digitsOnly(person.phone);
  const doc = documentKey(person.rg);
  const keys = [];
  if (phone.length >= 10 && !/^(.)\1*$/.test(phone)) keys.push(`p:${phone}`);
  if (doc) keys.push(`d:${doc}`);
  return keys;
}

/**
 * Monta os grupos com quem vai, a partir da lista como ela está agora.
 * O que foi marcado à mão vale primeiro. Quem está no automático se junta por
 * telefone ou documento, e entra num grupo marcado quando o contato é dele.
 */
export function buildTravelGroups(passengers, saved) {
  const going = passengers.filter((seat) => !seat.is_cancelled);
  const groups = new Map();
  const open = (id) => {
    if (!groups.has(id)) {
      const row = saved.find((group) => group.id === id);
      groups.set(id, { id, tags: row?.tags ?? [], note: row?.note ?? '', seats: [], reason: 'Marcado por você' });
    }
    return groups.get(id);
  };

  // Junta o automático: quem divide algum contato fica no mesmo conjunto.
  let clusters = [];
  for (const seat of going) {
    if (seat.group_id) open(seat.group_id).seats.push(seat);
    if (seat.group_id || seat.group_id === '') continue;
    const keys = contactKeys(seat);
    const touching = clusters.filter((cluster) => keys.some((key) => cluster.keys.has(key)));
    clusters = clusters.filter((cluster) => !touching.includes(cluster));
    clusters.push({
      seats: [...touching.flatMap((cluster) => cluster.seats), seat],
      keys: new Set([...touching.flatMap((cluster) => [...cluster.keys]), ...keys]),
    });
  }

  const result = [];
  for (const { seats, keys } of clusters) {
    const owner = saved.find((group) => group.keys.some((key) => keys.has(key)));
    if (owner) {
      open(owner.id).seats.push(...seats);
      continue;
    }
    const phones = seats.map((seat) => digitsOnly(seat.phone));
    const samePhone = phones.some((phone, index) => phone && phones.indexOf(phone) !== index);
    result.push({ id: null, tags: [], note: '', seats, reason: samePhone ? 'Mesmo telefone' : 'Mesmo documento' });
  }
  result.push(...groups.values());

  const position = new Map(going.map((seat, index) => [seat.id, index]));
  return result
    .filter((group) => group.seats.length > 1 || seatWish(group))
    .map((group) => {
      const seats = [...group.seats].sort((a, b) => position.get(a.id) - position.get(b.id));
      const names = seats.map((seat) => foldText(seat.name));
      return {
        ...group,
        seats,
        key: group.id ?? seats[0].id,
        repeatedName: names.some((name, index) => names.indexOf(name) !== index),
      };
    })
    .sort((a, b) => Boolean(seatWish(b)) - Boolean(seatWish(a)) || position.get(a.seats[0].id) - position.get(b.seats[0].id));
}
