/**
 * Cadastros repetidos: achar, juntar e desfazer.
 * O app só sugere. Quem decide é a pessoa na tela.
 */
const sqlite3 = require('sqlite3');
const { v4: uuidv4 } = require('uuid');

const DOC_MIN = 6;
const TEXT_FIELDS = ['phone', 'reference_point', 'reference_point_back'];
const SEAT_FLAGS = ['is_paid', 'is_cancelled', 'attendance', 'is_flagged'];
// Ao juntar dois lugares da mesma viagem, fica o status mais forte dos dois.
const ATTENDANCE_STRENGTH = ['cancelado', 'sem_resposta', 'reserva', 'confirmado'];

function strongerAttendance(a, b) {
  const rank = (value) => ATTENDANCE_STRENGTH.indexOf(value);
  return rank(a) >= rank(b) ? a : b;
}

function fail(status, message) {
  const error = new Error(message);
  error.status = status;
  return error;
}

function docKey(value) {
  const key = String(value || '').toLowerCase().replace(/[^0-9a-z]/g, '');
  if (key.length < DOC_MIN || /^(.)\1*$/.test(key)) return '';
  return key;
}

function pairKey(a, b) {
  return a < b ? [a, b] : [b, a];
}

function wrap(db) {
  return {
    run: (sql, params = []) =>
      new Promise((resolve, reject) => {
        db.run(sql, params, function onRun(err) {
          if (err) reject(err);
          else resolve(this);
        });
      }),
    all: (sql, params = []) =>
      new Promise((resolve, reject) => {
        db.all(sql, params, (err, rows) => (err ? reject(err) : resolve(rows)));
      }),
    get: (sql, params = []) =>
      new Promise((resolve, reject) => {
        db.get(sql, params, (err, row) => (err ? reject(err) : resolve(row)));
      }),
  };
}

/**
 * Conexão só para isto: na conexão principal, gravações de outros pedidos
 * entrariam na mesma transação e sumiriam junto num ROLLBACK.
 */
async function transaction(dbPath, task) {
  const db = new sqlite3.Database(dbPath);
  db.configure('busyTimeout', 5000);
  const q = wrap(db);
  try {
    await q.run('BEGIN IMMEDIATE');
    try {
      const result = await task(q);
      await q.run('COMMIT');
      return result;
    } catch (error) {
      await q.run('ROLLBACK');
      throw error;
    }
  } finally {
    db.close();
  }
}

async function setupMergeTables(q) {
  await q.run(`
    CREATE TABLE IF NOT EXISTS people_distinct (
      person_a TEXT NOT NULL,
      person_b TEXT NOT NULL,
      PRIMARY KEY (person_a, person_b)
    )
  `);
  await q.run(`
    CREATE TABLE IF NOT EXISTS people_merges (
      id TEXT PRIMARY KEY,
      kept_id TEXT NOT NULL,
      removed_id TEXT NOT NULL,
      snapshot TEXT NOT NULL,
      created_at TEXT NOT NULL
    )
  `);
}

/** Guarda que estas pessoas são diferentes, para o par não voltar a aparecer. */
async function markDistinct(q, personId, otherIds) {
  const ids = Array.isArray(otherIds) ? otherIds.slice(0, 50) : [];
  for (const other of ids) {
    if (typeof other !== 'string' || !other || other === personId) continue;
    await q.run('INSERT OR IGNORE INTO people_distinct (person_a, person_b) VALUES (?, ?)', pairKey(personId, other));
  }
}

async function listDuplicates(q, foldKey) {
  const people = await q.all('SELECT * FROM people');
  const seats = await q.all(`
    SELECT p.person_id, p.is_paid, p.is_cancelled, t.id AS trip_id, t.trip_date, t.origin, t.destination,
           t.status AS trip_status
    FROM passengers p JOIN trips t ON t.id = p.trip_id
    ORDER BY t.trip_date DESC
  `);
  const distinct = new Set(
    (await q.all('SELECT person_a, person_b FROM people_distinct')).map((row) => `${row.person_a}|${row.person_b}`),
  );

  const byId = new Map(people.map((person) => [person.id, { ...person, trips: [] }]));
  for (const { person_id: personId, ...trip } of seats) byId.get(personId)?.trips.push(trip);

  const groups = new Map();
  for (const person of byId.values()) {
    const doc = docKey(person.rg);
    const name = foldKey(person.name);
    for (const key of [doc && `d:${doc}`, name && `n:${name}`]) {
      if (!key) continue;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(person);
    }
  }

  const pairs = new Map();
  for (const group of groups.values()) {
    for (let i = 0; i < group.length; i += 1) {
      for (let j = i + 1; j < group.length; j += 1) {
        const key = pairKey(group[i].id, group[j].id).join('|');
        if (distinct.has(key) || pairs.has(key)) continue;
        // Primeiro quem tem mais viagens; no empate, o cadastro mais novo.
        const people2 = [group[i], group[j]].sort(
          (a, b) =>
            b.trips.length - a.trips.length || String(b.created_at).localeCompare(String(a.created_at)),
        );
        const [a, b] = people2;
        const tripsOfB = new Set(b.trips.map((trip) => trip.trip_id));
        const sharedTrips = a.trips.filter((trip) => tripsOfB.has(trip.trip_id));
        const sameDoc = Boolean(docKey(a.rg)) && docKey(a.rg) === docKey(b.rg);
        const sameName = foldKey(a.name) === foldKey(b.name);
        pairs.set(key, {
          id: key,
          people: people2,
          same_document: sameDoc,
          same_name: sameName,
          shared_trips: sharedTrips,
          rank: (sharedTrips.length ? 4 : 0) + (sameDoc && sameName ? 2 : 0) + (sameDoc ? 1 : 0),
        });
      }
    }
  }
  return [...pairs.values()]
    .sort((x, y) => y.rank - x.rank || x.people[0].name.localeCompare(y.people[0].name, 'pt'))
    .map(({ rank, ...pair }) => pair);
}

async function mergePeople(q, keepId, removeId) {
  if (!keepId || !removeId || keepId === removeId) throw fail(400, 'Escolha dois cadastros diferentes.');
  const kept = await q.get('SELECT * FROM people WHERE id = ?', [keepId]);
  const removed = await q.get('SELECT * FROM people WHERE id = ?', [removeId]);
  if (!kept || !removed) throw fail(404, 'Um destes cadastros não existe mais. Abra a lista de novo.');

  const keptSeats = await q.all('SELECT * FROM passengers WHERE person_id = ?', [keepId]);
  const removedSeats = await q.all('SELECT * FROM passengers WHERE person_id = ?', [removeId]);

  const after = { ...kept };
  for (const field of TEXT_FIELDS) {
    if (!String(kept[field] || '').trim()) after[field] = removed[field] || '';
  }
  if (!String(kept.rg || '').trim() && String(removed.rg || '').trim()) {
    after.rg = removed.rg;
    after.doc_type = removed.doc_type;
  }

  const joined = []; // os dois estavam na mesma viagem
  for (const seat of removedSeats) {
    const twin = keptSeats.find((item) => item.trip_id === seat.trip_id);
    if (!twin) {
      await q.run('UPDATE passengers SET person_id = ? WHERE id = ?', [keepId, seat.id]);
      continue;
    }
    const flags = {
      is_paid: twin.is_paid || seat.is_paid ? 1 : 0,
      is_cancelled: twin.is_cancelled && seat.is_cancelled ? 1 : 0,
      attendance: strongerAttendance(twin.attendance, seat.attendance),
      is_flagged: twin.is_flagged || seat.is_flagged ? 1 : 0,
    };
    await q.run('DELETE FROM passengers WHERE id = ?', [seat.id]);
    await q.run('UPDATE passengers SET is_paid = ?, is_cancelled = ?, attendance = ?, is_flagged = ? WHERE id = ?', [
      flags.is_paid, flags.is_cancelled, flags.attendance, flags.is_flagged, twin.id,
    ]);
    // O pedido de lugar não se perde: quem fica herda o grupo, se não tinha um.
    const inherits = twin.group_id == null && seat.group_id != null;
    if (inherits) await q.run('UPDATE passengers SET group_id = ? WHERE id = ?', [seat.group_id, twin.id]);
    joined.push({ seat, twin, flags, inherits });
  }

  await writePerson(q, after);
  await q.run('DELETE FROM people WHERE id = ?', [removeId]);

  const id = uuidv4();
  const snapshot = { kept, removed, after, moved: removedSeats.filter((s) => !joined.some((j) => j.seat.id === s.id)), joined };
  await q.run('INSERT INTO people_merges (id, kept_id, removed_id, snapshot, created_at) VALUES (?, ?, ?, ?, ?)', [
    id, keepId, removeId, JSON.stringify(snapshot), new Date().toISOString(),
  ]);
  return { id, kept_name: after.name, removed_name: removed.name };
}

/** Grava o cadastro e a cópia de nome, documento e telefone que fica em cada lugar. */
async function writePerson(q, person) {
  await q.run(
    'UPDATE people SET rg = ?, phone = ?, doc_type = ?, reference_point = ?, reference_point_back = ? WHERE id = ?',
    [person.rg, person.phone, person.doc_type, person.reference_point, person.reference_point_back, person.id],
  );
  await q.run('UPDATE passengers SET name = ?, rg = ?, phone = ? WHERE person_id = ?', [
    person.name, person.rg || '', person.phone || '', person.id,
  ]);
}

/** Desfaz só o que a junção mudou: o que foi alterado depois dela continua. */
async function undoMerge(q, mergeId) {
  const merge = await q.get('SELECT * FROM people_merges WHERE id = ?', [mergeId]);
  if (!merge) throw fail(404, 'Esta junção já foi desfeita.');
  const { kept, removed, after, moved, joined } = JSON.parse(merge.snapshot);
  const now = await q.get('SELECT * FROM people WHERE id = ?', [merge.kept_id]);
  if (!now) throw fail(400, 'Este cadastro foi juntado com outro depois. Desfaça primeiro a junção mais nova.');

  const columns = Object.keys(removed);
  await q.run(
    `INSERT INTO people (${columns.join(', ')}) VALUES (${columns.map(() => '?').join(', ')})`,
    columns.map((column) => removed[column]),
  );

  for (const seat of moved) {
    await q.run('UPDATE passengers SET person_id = ?, name = ?, rg = ?, phone = ? WHERE id = ? AND person_id = ?', [
      removed.id, removed.name, removed.rg || '', removed.phone || '', seat.id, kept.id,
    ]);
  }

  for (const { seat, twin, flags, inherits } of joined) {
    const trip = await q.get('SELECT id, capacity FROM trips WHERE id = ?', [seat.trip_id]);
    const current = await q.get('SELECT * FROM passengers WHERE id = ?', [twin.id]);
    if (!trip || !current) continue; // a viagem ou o lugar saiu depois: não volta
    for (const flag of SEAT_FLAGS) {
      // Junção antiga, de antes dos quatro status, não guardou o status: fica como está.
      if (flags[flag] === undefined || twin[flag] === undefined) continue;
      if (current[flag] === flags[flag]) {
        await q.run(`UPDATE passengers SET ${flag} = ? WHERE id = ?`, [twin[flag], twin.id]);
      }
    }
    if (inherits && current.group_id === seat.group_id) {
      await q.run('UPDATE passengers SET group_id = NULL WHERE id = ?', [twin.id]);
    }
    const seatColumns = Object.keys(seat);
    await q.run(
      `INSERT INTO passengers (${seatColumns.join(', ')}) VALUES (${seatColumns.map(() => '?').join(', ')})`,
      seatColumns.map((column) => seat[column]),
    );
    if (seat.attendance === undefined) {
      // Lugar guardado antes dos quatro status: volta como era ("vai" = Confirmado).
      await q.run('UPDATE passengers SET attendance = ? WHERE id = ?', [seat.is_cancelled ? 'cancelado' : 'confirmado', seat.id]);
    }
    const going = await q.get(
      'SELECT COUNT(*) AS count FROM passengers WHERE trip_id = ? AND is_cancelled = 0',
      [trip.id],
    );
    if (going.count > trip.capacity) {
      throw fail(400, 'Não dá para desfazer: a vaga que sobrou já foi ocupada. Aumente as vagas da viagem e tente de novo.');
    }
  }

  const back = { ...now };
  for (const field of [...TEXT_FIELDS, 'rg', 'doc_type']) {
    if (now[field] === after[field]) back[field] = kept[field];
  }
  await writePerson(q, back);
  await q.run('DELETE FROM people_merges WHERE id = ?', [mergeId]);
  return { ok: true };
}

async function listMerges(q) {
  const rows = await q.all('SELECT id, snapshot, created_at FROM people_merges ORDER BY created_at DESC LIMIT 20');
  return rows.map((row) => {
    const { kept, removed } = JSON.parse(row.snapshot);
    return { id: row.id, created_at: row.created_at, kept_name: kept.name, removed_name: removed.name };
  });
}

/** Quem foi excluído não fica guardado nas cópias de desfazer. */
async function forgetPerson(q, personId) {
  await q.run('DELETE FROM people_merges WHERE kept_id = ? OR removed_id = ?', [personId, personId]);
  await q.run('DELETE FROM people_distinct WHERE person_a = ? OR person_b = ?', [personId, personId]);
}

module.exports = {
  docKey, fail, forgetPerson, listDuplicates, listMerges, markDistinct, mergePeople, setupMergeTables, transaction, undoMerge,
};
