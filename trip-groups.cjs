/**
 * Quem viaja junto: só o que a pessoa mudou à mão fica gravado.
 * A sugestão por telefone ou documento é calculada na tela (src/lib/travelGroups.js).
 *
 * passengers.group_id: NULL = automático, '' = separado à mão, senão = id em trip_groups.
 */
const { v4: uuidv4 } = require('uuid');
const { docKey, fail } = require('./people-merge.cjs');

const TAGS = new Set(['frente', 'fundo', 'motorista', 'contrario', 'janela', 'banheiro']);
const NOTE_MAX = 120;

async function setupGroupTables(q) {
  await q.run(`
    CREATE TABLE IF NOT EXISTS trip_groups (
      id TEXT PRIMARY KEY,
      trip_id TEXT NOT NULL,
      tags TEXT NOT NULL DEFAULT '[]',
      note TEXT NOT NULL DEFAULT '',
      keys TEXT NOT NULL DEFAULT '[]'
    )
  `);
  const columns = await q.all('PRAGMA table_info(passengers)');
  if (!columns.some((column) => column.name === 'group_id')) {
    await q.run('ALTER TABLE passengers ADD COLUMN group_id TEXT');
  }
}

/** Tem que bater com contactKeys de src/lib/travelGroups.js. */
function contactKeys(person) {
  const phone = String(person.phone || '').replace(/\D/g, '');
  const doc = docKey(person.rg);
  const keys = [];
  if (phone.length >= 10 && !/^(.)\1*$/.test(phone)) keys.push(`p:${phone}`);
  if (doc) keys.push(`d:${doc}`);
  return keys;
}

async function dropEmptyGroups(q) {
  await q.run('DELETE FROM trip_groups WHERE id NOT IN (SELECT group_id FROM passengers WHERE group_id IS NOT NULL)');
}

async function readGroups(q, tripId) {
  const rows = await q.all('SELECT * FROM trip_groups WHERE trip_id = ?', [tripId]);
  const seats = await q.all('SELECT id, group_id FROM passengers WHERE trip_id = ?', [tripId]);
  return {
    groups: rows.map((row) => ({ id: row.id, tags: JSON.parse(row.tags), note: row.note, keys: JSON.parse(row.keys) })),
    seats,
  };
}

function idList(value) {
  return Array.isArray(value) ? [...new Set(value.filter((id) => typeof id === 'string' && id))] : [];
}

async function saveGroup(q, tripId, body) {
  const members = idList(body?.seat_ids);
  const removed = idList(body?.removed_ids).filter((id) => !members.includes(id));
  const tags = idList(body?.tags).filter((tag) => TAGS.has(tag));
  const note = String(body?.note ?? '').trim().replace(/\s+/g, ' ');
  if (note.length > NOTE_MAX) throw fail(400, `O recado é grande demais. O limite é ${NOTE_MAX} letras.`);

  const tripSeats = await q.all('SELECT id FROM passengers WHERE trip_id = ?', [tripId]);
  const known = new Set(tripSeats.map((seat) => seat.id));
  if ([...members, ...removed].some((id) => !known.has(id))) {
    throw fail(400, 'A lista de pessoas mudou. Abra a viagem de novo.');
  }

  let id = null;
  if (body?.id) {
    const group = await q.get('SELECT id FROM trip_groups WHERE id = ? AND trip_id = ?', [body.id, tripId]);
    if (!group) throw fail(404, 'Este grupo não existe mais. Abra a viagem de novo.');
    id = group.id;
  }

  for (const seat of removed) await q.run("UPDATE passengers SET group_id = '' WHERE id = ?", [seat]);

  if (members.length === 1 && !tags.length && !note) {
    // Uma pessoa só e sem pedido de lugar não é grupo: fica separada.
    await q.run("UPDATE passengers SET group_id = '' WHERE id = ?", [members[0]]);
  } else if (members.length) {
    if (!id) {
      id = uuidv4();
      await q.run('INSERT INTO trip_groups (id, trip_id) VALUES (?, ?)', [id, tripId]);
    }
    for (const seat of members) await q.run('UPDATE passengers SET group_id = ? WHERE id = ?', [id, seat]);

    // Quem chegar depois com estes contatos entra no grupo sozinho. Contato que também é de
    // alguém de fora não vale: senão o resto da família voltaria para o grupo.
    const people = await q.all(
      `SELECT p.group_id, p.is_cancelled, pe.phone, pe.rg
       FROM passengers p JOIN people pe ON pe.id = p.person_id WHERE p.trip_id = ?`,
      [tripId],
    );
    const outside = new Set(
      people
        .filter((person) => person.group_id !== id && person.group_id !== '' && !person.is_cancelled)
        .flatMap(contactKeys),
    );
    const keys = [...new Set(people.filter((person) => person.group_id === id).flatMap(contactKeys))]
      .filter((key) => !outside.has(key));
    await q.run('UPDATE trip_groups SET tags = ?, note = ?, keys = ? WHERE id = ?', [
      JSON.stringify(tags), note, JSON.stringify(keys), id,
    ]);
  }
  await dropEmptyGroups(q);
  return readGroups(q, tripId);
}

/** Volta para a sugestão automática: um grupo, ou (sem id) quem foi separado à mão. */
async function resetGroup(q, tripId, groupId) {
  await q.run('UPDATE passengers SET group_id = NULL WHERE trip_id = ? AND group_id = ?', [tripId, groupId || '']);
  await dropEmptyGroups(q);
  return readGroups(q, tripId);
}

module.exports = { dropEmptyGroups, readGroups, resetGroup, saveGroup, setupGroupTables };
