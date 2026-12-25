const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const { promisify } = require('util');
const express = require('express');
const cors = require('cors');
const sqlite3 = require('sqlite3').verbose();
const { v4: uuidv4 } = require('uuid');
const path = require('path');
const {
  forgetPerson, listDuplicates, listMerges, markDistinct, mergePeople, setupMergeTables, transaction, undoMerge,
} = require('./people-merge.cjs');
const { dropEmptyGroups, readGroups, resetGroup, saveGroup, setupGroupTables } = require('./trip-groups.cjs');

const scrypt = promisify(crypto.scrypt);

const app = express();
app.use(cors());
app.use(express.json());

const dbPath = process.env.DB_PATH || path.join(__dirname, 'database.sqlite');
const db = new sqlite3.Database(dbPath);
db.configure('busyTimeout', 5000); // espera a junção de cadastros, que usa outra conexão

function run(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.run(sql, params, function onRun(err) {
      if (err) reject(err);
      else resolve(this);
    });
  });
}

function all(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.all(sql, params, (err, rows) => (err ? reject(err) : resolve(rows)));
  });
}

function get(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.get(sql, params, (err, row) => (err ? reject(err) : resolve(row)));
  });
}

const query = { run, all, get };

function trimText(value) {
  return String(value || '')
    .trim()
    .replace(/\s+/g, ' ');
}

function foldKey(value) {
  return trimText(value)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

const REFERENCE_SIDES = {
  going: { field: 'reference_point', other: 'reference_point_back' },
  back: { field: 'reference_point_back', other: 'reference_point' },
};

function referenceSide(name) {
  return REFERENCE_SIDES[name] || null;
}

function groupReferenceSide(rows, field, other) {
  const groups = new Map();
  for (const row of rows) {
    const label = trimText(row[field]);
    const key = foldKey(label);
    if (!key) continue;
    if (!groups.has(key)) {
      groups.set(key, { label, count: 0, names: [], conflicts: 0, spellings: new Map() });
    }
    const group = groups.get(key);
    group.count += 1;
    group.names.push(row.name);
    group.spellings.set(label, (group.spellings.get(label) || 0) + 1);
    const otherLabel = trimText(row[other]);
    if (otherLabel && foldKey(otherLabel) !== key) group.conflicts += 1;
  }
  return [...groups.values()]
    .map((group) => {
      const label = [...group.spellings.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'pt'))[0][0];
      return {
        label,
        count: group.count,
        names: group.names,
        conflicts: group.conflicts,
      };
    })
    .sort((a, b) => a.label.localeCompare(b.label, 'pt'));
}

async function referenceRows() {
  return all('SELECT id, name, reference_point, reference_point_back FROM people ORDER BY name COLLATE NOCASE ASC');
}

function inferDocType(docStr) {
  const digits = (docStr || '').replace(/\D/g, '');
  if (digits.length === 11 && !/[a-zA-Z]/.test(docStr || '')) return 'CPF';
  if (digits.length === 32) return 'Certidão';
  if (docStr && String(docStr).trim()) return 'RG';
  return 'Outro';
}

function personKey(name, rg, phone) {
  return [name, rg, phone]
    .map((value) => (value || '').trim().toLowerCase())
    .join('|');
}

function toISODate(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function dateForWeekday(weekday, from) {
  const date = new Date(from);
  date.setHours(0, 0, 0, 0);
  const delta = (Number(weekday) - date.getDay() + 7) % 7;
  date.setDate(date.getDate() + delta);
  return date;
}

/**
 * Status do lugar, na ordem do toque: Reserva → Confirmado → Sem resposta → Cancelado → Reserva.
 * `is_cancelled` continua no banco e anda junto: é 1 só quando o status é cancelado.
 */
const ATTENDANCE = ['reserva', 'confirmado', 'sem_resposta', 'cancelado'];

function mapSeat(row) {
  if (!row) return row;
  const cancelled = row.is_cancelled === 1 || row.is_cancelled === true;
  return {
    ...row,
    attendance: ATTENDANCE.includes(row.attendance) ? row.attendance : cancelled ? 'cancelado' : 'reserva',
    is_paid: row.is_paid === 1 || row.is_paid === true,
    is_cancelled: row.is_cancelled === 1 || row.is_cancelled === true,
    is_flagged: row.is_flagged === 1 || row.is_flagged === true,
  };
}

/**
 * Cancelado não conta na lotação nem nos pagos. Reserva, Confirmado e Sem resposta ocupam o lugar.
 * `dropped_count` é quantos cancelaram; os outros três são só para a tela mostrar.
 */
const TRIP_COUNTS_SQL = `COUNT(CASE WHEN p.is_cancelled = 0 THEN p.id END) AS passenger_count,
             SUM(CASE WHEN p.is_paid = 1 AND p.is_cancelled = 0 THEN 1 ELSE 0 END) AS paid_count,
             SUM(CASE WHEN p.is_cancelled = 1 THEN 1 ELSE 0 END) AS dropped_count,
             SUM(CASE WHEN p.is_cancelled = 0 AND p.attendance = 'confirmado' THEN 1 ELSE 0 END) AS confirmed_count,
             SUM(CASE WHEN p.is_cancelled = 0 AND p.attendance = 'reserva' THEN 1 ELSE 0 END) AS reserved_count,
             SUM(CASE WHEN p.is_cancelled = 0 AND p.attendance = 'sem_resposta' THEN 1 ELSE 0 END) AS no_answer_count`;

const SEAT_COLUMNS = `p.id, p.trip_id, p.person_id, p.is_paid, p.is_cancelled, p.attendance, p.is_flagged, p.group_id, p.created_at,
             pe.name, pe.rg, pe.phone, pe.doc_type, pe.reference_point, pe.reference_point_back`;

function asyncRoute(handler) {
  return (req, res) => {
    Promise.resolve(handler(req, res)).catch((err) => {
      console.error(err);
      if (!res.headersSent) res.status(500).json({ error: err.message });
    });
  };
}

async function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const derived = await scrypt(password, salt, 64);
  return `${salt.toString('hex')}:${derived.toString('hex')}`;
}

async function verifyPassword(password, stored) {
  const [saltHex, hashHex] = String(stored || '').split(':');
  if (!saltHex || !hashHex) return false;
  const salt = Buffer.from(saltHex, 'hex');
  const expected = Buffer.from(hashHex, 'hex');
  const derived = await scrypt(password, salt, expected.length);
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

const PASSWORD_MIN = 8;
const LOGIN_MAX_FAILS = 5;
const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const loginAttempts = new Map(); // endereço -> { count, resetAt }

/** Pelo túnel todo mundo chega com o mesmo IP; o Cloudflare manda o verdadeiro neste cabeçalho. */
function clientAddress(req) {
  return String(req.headers['cf-connecting-ip'] || req.socket.remoteAddress || '');
}

/**
 * Conta a tentativa antes de conferir a senha, para pedidos em paralelo não furarem o limite.
 * Devolve quantos segundos falta esperar, ou 0 se pode tentar.
 */
function takeLoginAttempt(address) {
  const now = Date.now();
  for (const [key, entry] of loginAttempts) {
    if (entry.resetAt <= now) loginAttempts.delete(key);
  }
  const entry = loginAttempts.get(address) || { count: 0, resetAt: now + LOGIN_WINDOW_MS };
  if (entry.count >= LOGIN_MAX_FAILS) return Math.ceil((entry.resetAt - now) / 1000);
  entry.count += 1;
  loginAttempts.set(address, entry);
  return 0;
}

// Conferir a vaga e sentar a pessoa são passos separados no banco.
// A fila faz um pedido por vez, para dois toques juntos não passarem da lotação.
let seatQueue = Promise.resolve();
function withSeatLock(task) {
  const result = seatQueue.then(task);
  seatQueue = result.catch(() => {});
  return result;
}

function readBearer(req) {
  const header = String(req.headers.authorization || '');
  const match = header.match(/^Bearer\s+(\S+)/i);
  return match ? match[1] : '';
}

function sessionExpiry(remember) {
  const expires = new Date();
  if (remember) expires.setFullYear(expires.getFullYear() + 1);
  else expires.setHours(expires.getHours() + 12);
  return expires.toISOString();
}

function requireAuth(req, res, next) {
  Promise.resolve()
    .then(async () => {
      const token = readBearer(req);
      if (!token) {
        res.status(401).json({ error: 'Faça o login para continuar.' });
        return;
      }
      const session = await get(
        `
          SELECT s.token, s.expires_at, u.id AS user_id, u.username
          FROM sessions s
          JOIN users u ON u.id = s.user_id
          WHERE s.token = ?
        `,
        [token],
      );
      if (!session || Date.parse(session.expires_at) <= Date.now()) {
        if (session) await run('DELETE FROM sessions WHERE token = ?', [token]);
        res.status(401).json({ error: 'Faça o login para continuar.' });
        return;
      }
      req.user = { id: session.user_id, username: session.username };
      next();
    })
    .catch((err) => {
      console.error(err);
      if (!res.headersSent) res.status(500).json({ error: err.message });
    });
}

async function setupDatabase() {
  await run(`
    CREATE TABLE IF NOT EXISTS trips (
      id TEXT PRIMARY KEY,
      origin TEXT NOT NULL,
      destination TEXT NOT NULL,
      trip_date TEXT NOT NULL,
      capacity INTEGER NOT NULL DEFAULT 45,
      price REAL NOT NULL DEFAULT 0.00,
      status TEXT NOT NULL DEFAULT 'upcoming',
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);

  await run(`
    CREATE TABLE IF NOT EXISTS passengers (
      id TEXT PRIMARY KEY,
      trip_id TEXT NOT NULL,
      name TEXT NOT NULL,
      rg TEXT,
      phone TEXT,
      is_paid INTEGER NOT NULL DEFAULT 0,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY(trip_id) REFERENCES trips(id) ON DELETE CASCADE
    )
  `);

  await run(`
    CREATE TABLE IF NOT EXISTS people (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      rg TEXT,
      phone TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);

  await run(`
    CREATE TABLE IF NOT EXISTS app_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL DEFAULT ''
    )
  `);

  await run(`
    CREATE TABLE IF NOT EXISTS schedule_rules (
      id TEXT PRIMARY KEY,
      weekday INTEGER NOT NULL,
      origin TEXT NOT NULL,
      destination TEXT NOT NULL,
      capacity INTEGER NOT NULL DEFAULT 45,
      sort_order INTEGER NOT NULL DEFAULT 0
    )
  `);

  await run(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      username TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL
    )
  `);

  await run(`
    CREATE TABLE IF NOT EXISTS sessions (
      token TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
    )
  `);

  await setupMergeTables(query);

  // Só no banco novo. A senha nunca fica no código: vem do ambiente ou é sorteada e sai no log.
  const admin = await get('SELECT id FROM users LIMIT 1');
  if (!admin) {
    const username = process.env.ADMIN_USER || 'Gomoura';
    const password = process.env.ADMIN_PASSWORD || crypto.randomBytes(9).toString('base64url');
    await run('INSERT INTO users (id, username, password_hash) VALUES (?, ?, ?)', [
      uuidv4(),
      username,
      await hashPassword(password),
    ]);
    if (!process.env.ADMIN_PASSWORD) {
      console.log(`Primeiro acesso: usuário ${username}, senha ${password} (troque em Ajustes)`);
    }
  }

  const columns = await all('PRAGMA table_info(passengers)');
  if (!columns.some((column) => column.name === 'person_id')) {
    await run('ALTER TABLE passengers ADD COLUMN person_id TEXT');
  }
  if (!columns.some((column) => column.name === 'is_cancelled')) {
    await run('ALTER TABLE passengers ADD COLUMN is_cancelled INTEGER NOT NULL DEFAULT 0');
  }
  if (!columns.some((column) => column.name === 'attendance')) {
    // Quem já estava na viagem antes dos quatro status: "vai" vira Confirmado, "não vai" vira Cancelado.
    // Assim o PDF, que só imprime Confirmado, continua saindo igual.
    await run("ALTER TABLE passengers ADD COLUMN attendance TEXT NOT NULL DEFAULT 'reserva'");
    await run("UPDATE passengers SET attendance = CASE WHEN is_cancelled = 1 THEN 'cancelado' ELSE 'confirmado' END");
  }
  if (!columns.some((column) => column.name === 'is_flagged')) {
    await run('ALTER TABLE passengers ADD COLUMN is_flagged INTEGER NOT NULL DEFAULT 0');
  }

  await setupGroupTables(query);

  const tripColumns = await all('PRAGMA table_info(trips)');
  if (!tripColumns.some((column) => column.name === 'notes')) {
    await run("ALTER TABLE trips ADD COLUMN notes TEXT NOT NULL DEFAULT ''");
  }

  const peopleColumns = await all('PRAGMA table_info(people)');
  if (!peopleColumns.some((column) => column.name === 'reference_point')) {
    await run("ALTER TABLE people ADD COLUMN reference_point TEXT NOT NULL DEFAULT ''");
  }
  if (!peopleColumns.some((column) => column.name === 'reference_point_back')) {
    await run("ALTER TABLE people ADD COLUMN reference_point_back TEXT NOT NULL DEFAULT ''");
  }

  if (!peopleColumns.some((column) => column.name === 'doc_type')) {
    await run("ALTER TABLE people ADD COLUMN doc_type TEXT NOT NULL DEFAULT 'Outro'");
    const peopleRows = await all('SELECT id, rg FROM people');
    for (const person of peopleRows) {
      await run('UPDATE people SET doc_type = ? WHERE id = ?', [inferDocType(person.rg), person.id]);
    }
  }

  const orphans = await all(`
    SELECT id, name, rg, phone
    FROM passengers
    WHERE person_id IS NULL OR person_id = ''
  `);

  const groups = new Map();
  for (const row of orphans) {
    const name = (row.name || '').trim();
    if (!name) continue;
    const key = personKey(name, row.rg, row.phone);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push({ ...row, name });
  }

  for (const group of groups.values()) {
    const sample = group[0];
    const personId = uuidv4();
    await run(
      'INSERT INTO people (id, name, rg, phone, doc_type) VALUES (?, ?, ?, ?, ?)',
      [personId, sample.name, sample.rg || '', sample.phone || '', inferDocType(sample.rg)],
    );
    for (const row of group) {
      await run('UPDATE passengers SET person_id = ?, name = ? WHERE id = ?', [
        personId,
        sample.name,
        row.id,
      ]);
    }
  }

  const duplicates = await all(`
    SELECT trip_id, person_id, MIN(id) AS keep_id
    FROM passengers
    WHERE person_id IS NOT NULL AND person_id != ''
    GROUP BY trip_id, person_id
    HAVING COUNT(*) > 1
  `);
  for (const duplicate of duplicates) {
    await run(
      'DELETE FROM passengers WHERE trip_id = ? AND person_id = ? AND id != ?',
      [duplicate.trip_id, duplicate.person_id, duplicate.keep_id],
    );
  }

  await run(
    'CREATE UNIQUE INDEX IF NOT EXISTS idx_trip_person ON passengers(trip_id, person_id)',
  );
  await run(
    'CREATE INDEX IF NOT EXISTS idx_passenger_person ON passengers(person_id)',
  );

  const ruleCount = await get('SELECT COUNT(*) AS count FROM schedule_rules');
  if (!ruleCount || ruleCount.count === 0) {
    await run(
      `INSERT INTO schedule_rules (id, weekday, origin, destination, capacity, sort_order)
       VALUES (?, ?, ?, ?, ?, ?), (?, ?, ?, ?, ?, ?)`,
      [
        uuidv4(), 2, 'Uberlândia', 'Pirapora', 45, 0,
        uuidv4(), 4, 'Pirapora', 'Uberlândia', 45, 1,
      ],
    );
  }
}

function mapTrip(row) {
  if (!row) return null;
  const passengerCount = Number(row.passenger_count ?? 0);
  const paidCount = Number(row.paid_count ?? 0);
  const droppedCount = Number(row.dropped_count ?? 0);
  return {
    ...row,
    notes: row.notes ?? '',
    passenger_count: passengerCount,
    paid_count: paidCount,
    dropped_count: droppedCount,
    confirmed_count: Number(row.confirmed_count ?? 0),
    reserved_count: Number(row.reserved_count ?? 0),
    no_answer_count: Number(row.no_answer_count ?? 0),
    passengers: [{ count: passengerCount }],
  };
}

async function tripWithCount(id) {
  const row = await get(
    `
      SELECT t.*,
${TRIP_COUNTS_SQL}
      FROM trips t
      LEFT JOIN passengers p ON t.id = p.trip_id
      WHERE t.id = ?
      GROUP BY t.id
    `,
    [id],
  );
  return mapTrip(row);
}

async function assertSeatAvailable(tripId, personId) {
  const trip = await get('SELECT id, capacity FROM trips WHERE id = ?', [tripId]);
  if (!trip) {
    const error = new Error('Viagem não encontrada.');
    error.status = 404;
    throw error;
  }

  const occupied = await get(
    'SELECT COUNT(*) AS count FROM passengers WHERE trip_id = ? AND is_cancelled = 0',
    [tripId],
  );
  if (occupied.count >= trip.capacity) {
    const error = new Error('Esta excursão já atingiu a lotação máxima.');
    error.status = 400;
    throw error;
  }

  if (personId) {
    const existing = await get(
      'SELECT id FROM passengers WHERE trip_id = ? AND person_id = ? AND is_cancelled = 0',
      [tripId, personId],
    );
    if (existing) {
      const error = new Error('Esta pessoa já está nesta viagem.');
      error.status = 400;
      throw error;
    }
  }

  return trip;
}

async function seatById(id) {
  const row = await get(
    `
      SELECT ${SEAT_COLUMNS}
      FROM passengers p
      JOIN people pe ON pe.id = p.person_id
      WHERE p.id = ?
    `,
    [id],
  );
  return mapSeat(row);
}

app.post('/api/login', asyncRoute(async (req, res) => {
  const username = String(req.body?.username || '').trim();
  const password = String(req.body?.password || '');
  const remember = Boolean(req.body?.remember);
  const address = clientAddress(req);
  const wait = takeLoginAttempt(address);
  if (wait > 0) {
    res.set('Retry-After', String(wait));
    const minutes = Math.ceil(wait / 60);
    return res.status(429).json({
      error: `Muitas tentativas. Espere ${minutes} ${minutes === 1 ? 'minuto' : 'minutos'} e tente de novo.`,
    });
  }
  const user = await get('SELECT * FROM users WHERE username = ? COLLATE NOCASE', [username]);
  const valid = user ? await verifyPassword(password, user.password_hash) : false;
  if (!valid) {
    return res.status(401).json({ error: 'Usuário ou senha inválidos.' });
  }
  loginAttempts.delete(address);

  const token = crypto.randomBytes(32).toString('hex');
  await run('INSERT INTO sessions (token, user_id, expires_at) VALUES (?, ?, ?)', [
    token,
    user.id,
    sessionExpiry(remember),
  ]);
  res.json({ token, username: user.username });
}));

app.post('/api/logout', requireAuth, asyncRoute(async (req, res) => {
  const token = readBearer(req);
  if (token) await run('DELETE FROM sessions WHERE token = ?', [token]);
  res.json({ ok: true });
}));

app.get('/api/me', requireAuth, asyncRoute(async (req, res) => {
  res.json({ username: req.user.username });
}));

app.use('/api', (req, res, next) => {
  if (req.path === '/login') return next();
  return requireAuth(req, res, next);
});

app.put('/api/password', asyncRoute(async (req, res) => {
  const current = String(req.body?.current || '');
  const next = String(req.body?.next || '');
  const user = await get('SELECT * FROM users WHERE id = ?', [req.user.id]);
  // 400 e não 401: senha atual errada não derruba a sessão na tela.
  if (!user || !(await verifyPassword(current, user.password_hash))) {
    return res.status(400).json({ error: 'A senha atual não confere.' });
  }
  if (next.length < PASSWORD_MIN) {
    return res.status(400).json({ error: `A senha nova precisa de pelo menos ${PASSWORD_MIN} caracteres.` });
  }
  if (next === current) {
    return res.status(400).json({ error: 'A senha nova precisa ser diferente da atual.' });
  }
  await run('UPDATE users SET password_hash = ? WHERE id = ?', [await hashPassword(next), user.id]);
  await run('DELETE FROM sessions WHERE user_id = ? AND token != ?', [user.id, readBearer(req)]);
  res.json({ ok: true });
}));

app.get('/api/trips', asyncRoute(async (_req, res) => {
  const rows = await all(`
    SELECT t.*,
           ${TRIP_COUNTS_SQL}
    FROM trips t
    LEFT JOIN passengers p ON t.id = p.trip_id
    GROUP BY t.id
    ORDER BY t.trip_date ASC
  `);
  res.json(rows.map(mapTrip));
}));

app.post('/api/trips', asyncRoute(async (req, res) => {
  const { origin, destination, trip_date, capacity } = req.body;
  if (!origin?.trim() || !destination?.trim() || !trip_date) {
    return res.status(400).json({ error: 'Origem, destino e data são obrigatórios.' });
  }
  const id = uuidv4();
  await run(
    'INSERT INTO trips (id, origin, destination, trip_date, capacity, price) VALUES (?, ?, ?, ?, ?, 0)',
    [id, origin.trim(), destination.trim(), trip_date, Number(capacity) || 45],
  );
  res.json([await tripWithCount(id)]);
}));

app.put('/api/trips/:id', asyncRoute(async (req, res) => {
  const { origin, destination, trip_date, capacity } = req.body;
  if (!origin?.trim() || !destination?.trim() || !trip_date) {
    return res.status(400).json({ error: 'Origem, destino e data são obrigatórios.' });
  }
  const seats = await get(
    'SELECT COUNT(*) AS count FROM passengers WHERE trip_id = ? AND is_cancelled = 0',
    [req.params.id],
  );
  const nextCapacity = Number(capacity) || 45;
  if (seats.count > nextCapacity) {
    return res.status(400).json({ error: 'A lotação não pode ficar menor que o número de pessoas já colocadas.' });
  }
  const result = await run(
    'UPDATE trips SET origin = ?, destination = ?, trip_date = ?, capacity = ? WHERE id = ?',
    [origin.trim(), destination.trim(), trip_date, nextCapacity, req.params.id],
  );
  if (!result.changes) return res.status(404).json({ error: 'Viagem não encontrada.' });
  res.json(await tripWithCount(req.params.id));
}));

app.patch('/api/trips/:id/cancel', asyncRoute(async (req, res) => {
  const trip = await get('SELECT id, status FROM trips WHERE id = ?', [req.params.id]);
  if (!trip) return res.status(404).json({ error: 'Viagem não encontrada.' });
  if (trip.status === 'cancelled') {
    return res.status(400).json({ error: 'Esta viagem já está cancelada.' });
  }
  await run("UPDATE trips SET status = 'cancelled' WHERE id = ?", [req.params.id]);
  res.json(await tripWithCount(req.params.id));
}));

app.patch('/api/trips/:id/restore', asyncRoute(async (req, res) => {
  const trip = await get('SELECT id, status FROM trips WHERE id = ?', [req.params.id]);
  if (!trip) return res.status(404).json({ error: 'Viagem não encontrada.' });
  if (trip.status !== 'cancelled') {
    return res.status(400).json({ error: 'Só é possível voltar viagens canceladas.' });
  }
  await run("UPDATE trips SET status = 'upcoming' WHERE id = ?", [req.params.id]);
  res.json(await tripWithCount(req.params.id));
}));

const NOTES_MAX = 20000;

/**
 * Rede de segurança. A limpeza de verdade é a lista branca que roda no
 * navegador (src/lib/richText.js); aqui só barra o que nunca deveria chegar.
 */
const FORBIDDEN_NOTES = /<\s*(script|iframe|object|embed|link|meta|style|svg|form|input|button|textarea)\b|\son[a-z-]+\s*=|javascript\s*:/i;

app.patch('/api/trips/:id/notes', asyncRoute(async (req, res) => {
  const notes = String(req.body?.notes ?? '').replace(/\r\n/g, '\n').trim();
  if (notes.length > NOTES_MAX) {
    return res.status(400).json({ error: `Anotação grande demais. O limite é ${NOTES_MAX} caracteres.` });
  }
  if (FORBIDDEN_NOTES.test(notes)) {
    return res.status(400).json({
      error: 'O texto tem marcação que o app não aceita. Use os botões de formatação ou cole só o texto.',
    });
  }
  const result = await run('UPDATE trips SET notes = ? WHERE id = ?', [notes, req.params.id]);
  if (!result.changes) return res.status(404).json({ error: 'Viagem não encontrada.' });
  res.json(await tripWithCount(req.params.id));
}));

app.delete('/api/trips/:id', asyncRoute(async (req, res) => {
  const trip = await get('SELECT id, status FROM trips WHERE id = ?', [req.params.id]);
  if (!trip) return res.status(404).json({ error: 'Viagem não encontrada.' });
  if (trip.status !== 'cancelled') {
    return res.status(400).json({
      error: 'Cancele a viagem primeiro. Só é possível excluir de vez em Canceladas.',
    });
  }
  await run('DELETE FROM passengers WHERE trip_id = ?', [req.params.id]);
  await run('DELETE FROM trips WHERE id = ?', [req.params.id]);
  await dropEmptyGroups(query);
  res.json({ ok: true });
}));

app.post('/api/trips/generate-week', asyncRoute(async (_req, res) => {
  const rules = await all('SELECT * FROM schedule_rules ORDER BY sort_order ASC, weekday ASC');
  if (!rules.length) {
    return res.status(400).json({ error: 'Escolha o dia, a origem e o destino para criar a semana.' });
  }

  let from = new Date();
  from.setHours(0, 0, 0, 0);
  const created = [];

  for (let attempt = 0; attempt < 16; attempt += 1) {
    const anchor = dateForWeekday(rules[0].weekday, from);
    const candidates = [];
    for (const rule of rules) {
      const date = toISODate(dateForWeekday(rule.weekday, anchor));
      const existing = await get(
        'SELECT id FROM trips WHERE trip_date = ? AND origin = ? AND destination = ?',
        [date, rule.origin, rule.destination],
      );
      candidates.push({ rule, date, existing: Boolean(existing) });
    }

    if (candidates.every((item) => item.existing)) {
      const latest = candidates.map((item) => item.date).sort().at(-1);
      from = new Date(`${latest}T12:00:00`);
      from.setDate(from.getDate() + 1);
      continue;
    }

    for (const item of candidates) {
      if (item.existing) continue;
      const id = uuidv4();
      await run(
        'INSERT INTO trips (id, origin, destination, trip_date, capacity, price) VALUES (?, ?, ?, ?, ?, 0)',
        [id, item.rule.origin, item.rule.destination, item.date, item.rule.capacity],
      );
      created.push(await tripWithCount(id));
    }
    break;
  }

  if (!created.length) {
    return res.status(400).json({ error: 'Não foi possível criar novas viagens.' });
  }
  res.json({ created });
}));

app.get('/api/schedule', asyncRoute(async (_req, res) => {
  const rules = await all('SELECT * FROM schedule_rules ORDER BY sort_order ASC, weekday ASC');
  res.json(rules);
}));

app.put('/api/schedule', asyncRoute(async (req, res) => {
  const rules = Array.isArray(req.body?.rules) ? req.body.rules : null;
  if (!rules?.length) {
    return res.status(400).json({ error: 'Informe ao menos um dia da semana.' });
  }

  for (const rule of rules) {
    if (!rule.origin?.trim() || !rule.destination?.trim()) {
      return res.status(400).json({ error: 'Cada dia precisa de origem e destino.' });
    }
    const weekday = Number(rule.weekday);
    if (!Number.isInteger(weekday) || weekday < 0 || weekday > 6) {
      return res.status(400).json({ error: 'Dia da semana inválido.' });
    }
  }

  await run('DELETE FROM schedule_rules');
  for (const [index, rule] of rules.entries()) {
    await run(
      `INSERT INTO schedule_rules (id, weekday, origin, destination, capacity, sort_order)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [
        rule.id || uuidv4(),
        Number(rule.weekday),
        rule.origin.trim(),
        rule.destination.trim(),
        Number(rule.capacity) || 45,
        index,
      ],
    );
  }

  const saved = await all('SELECT * FROM schedule_rules ORDER BY sort_order ASC, weekday ASC');
  res.json(saved);
}));

app.get('/api/settings/whatsapp', asyncRoute(async (_req, res) => {
  const row = await get("SELECT value FROM app_settings WHERE key = 'whatsapp'");
  res.json({ phone: row?.value || '' });
}));

app.put('/api/settings/whatsapp', asyncRoute(async (req, res) => {
  const phone = String(req.body?.phone || '').replace(/\D/g, '').slice(0, 11);
  if (phone && phone.length < 10) {
    return res.status(400).json({ error: 'Informe o DDD e o número.' });
  }
  await run(
    `INSERT INTO app_settings (key, value) VALUES ('whatsapp', ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
    [phone],
  );
  res.json({ phone });
}));

app.get('/api/people', asyncRoute(async (_req, res) => {
  const rows = await all(
    `
      SELECT pe.*,
             COALESCE(s.trip_count, 0) AS trip_count,
             s.last_trip_date,
             s.last_trip_id
      FROM people pe
      LEFT JOIN (
        SELECT person_id, trip_count, last_trip_date, last_trip_id
        FROM (
          SELECT
            p.person_id,
            t.trip_date AS last_trip_date,
            t.id AS last_trip_id,
            COUNT(*) OVER (PARTITION BY p.person_id) AS trip_count,
            ROW_NUMBER() OVER (
              PARTITION BY p.person_id
              ORDER BY t.trip_date DESC, t.id DESC
            ) AS rn
          FROM passengers p
          JOIN trips t ON t.id = p.trip_id
          WHERE p.is_cancelled = 0 AND t.status != 'cancelled'
        ) ranked
        WHERE rn = 1
      ) s ON s.person_id = pe.id
      ORDER BY pe.name COLLATE NOCASE ASC
    `,
  );
  res.json(rows.map((row) => ({
    ...row,
    trip_count: Number(row.trip_count) || 0,
    past_count: Number(row.trip_count) || 0,
  })));
}));

app.get('/api/references', asyncRoute(async (_req, res) => {
  const rows = await referenceRows();
  res.json({
    going: groupReferenceSide(rows, 'reference_point', 'reference_point_back'),
    back: groupReferenceSide(rows, 'reference_point_back', 'reference_point'),
  });
}));

app.patch('/api/references', asyncRoute(async (req, res) => {
  const side = referenceSide(req.body?.side);
  const fromKey = foldKey(req.body?.label);
  const nextLabel = trimText(req.body?.to);
  if (!side) return res.status(400).json({ error: 'Escolha o itinerário.' });
  if (!fromKey) return res.status(400).json({ error: 'Escolha o ponto.' });
  if (!nextLabel) return res.status(400).json({ error: 'Informe o ponto.' });
  const rows = await referenceRows();
  const matches = rows.filter((row) => foldKey(row[side.field]) === fromKey);
  if (!matches.length) return res.status(404).json({ error: 'Ponto não encontrado.' });
  for (const row of matches) {
    await run(`UPDATE people SET ${side.field} = ? WHERE id = ?`, [nextLabel, row.id]);
  }
  res.json({ count: matches.length, label: nextLabel });
}));

app.post('/api/references/move', asyncRoute(async (req, res) => {
  const side = referenceSide(req.body?.side);
  const fromKey = foldKey(req.body?.label);
  if (!side) return res.status(400).json({ error: 'Escolha o itinerário.' });
  if (!fromKey) return res.status(400).json({ error: 'Escolha o ponto.' });
  const rows = await referenceRows();
  const matches = rows.filter((row) => foldKey(row[side.field]) === fromKey);
  if (!matches.length) return res.status(404).json({ error: 'Ponto não encontrado.' });
  const label = trimText(req.body.label);
  let conflicts = 0;
  for (const row of matches) {
    const otherLabel = trimText(row[side.other]);
    if (otherLabel && foldKey(otherLabel) !== fromKey) conflicts += 1;
    await run(`UPDATE people SET ${side.field} = '', ${side.other} = ? WHERE id = ?`, [label, row.id]);
  }
  res.json({ count: matches.length, conflicts, label });
}));

app.get('/api/duplicates', asyncRoute(async (_req, res) => {
  res.json({ pairs: await listDuplicates(query, foldKey), merges: await listMerges(query) });
}));

app.post('/api/duplicates/distinct', asyncRoute(async (req, res) => {
  const ids = Array.isArray(req.body?.ids) ? req.body.ids : [];
  if (ids.length !== 2 || ids.some((id) => typeof id !== 'string' || !id)) {
    return res.status(400).json({ error: 'Escolha dois cadastros.' });
  }
  await markDistinct(query, ids[0], [ids[1]]);
  res.json({ ok: true });
}));

/** Mexe em vários lugares de uma vez: entra na mesma fila de quem senta, e numa transação. */
function seatRoute(task) {
  return asyncRoute((req, res) => withSeatLock(async () => {
    try {
      res.json(await transaction(dbPath, (q) => task(q, req)));
    } catch (error) {
      if (!error.status) throw error;
      res.status(error.status).json({ error: error.message });
    }
  }));
}

app.post('/api/duplicates/merge', seatRoute((q, req) => mergePeople(q, req.body?.keep_id, req.body?.remove_id)));
app.post('/api/duplicates/merges/:id/undo', seatRoute((q, req) => undoMerge(q, req.params.id)));

app.get('/api/people/:id', asyncRoute(async (req, res) => {
  const person = await get('SELECT * FROM people WHERE id = ?', [req.params.id]);
  if (!person) return res.status(404).json({ error: 'Pessoa não encontrada.' });
  const trips = await all(
    `
      SELECT t.id, t.origin, t.destination, t.trip_date, t.status AS trip_status,
             p.is_paid, p.is_cancelled, p.attendance, p.id AS seat_id
      FROM passengers p
      JOIN trips t ON t.id = p.trip_id
      WHERE p.person_id = ?
      ORDER BY t.trip_date ASC
    `,
    [req.params.id],
  );
  res.json({ ...person, trips: trips.map(mapSeat) });
}));

app.post('/api/people', asyncRoute(async (req, res) => {
  const name = trimText(req.body?.name);
  if (!name) return res.status(400).json({ error: 'O nome é obrigatório.' });
  const id = uuidv4();
  await run(
    'INSERT INTO people (id, name, rg, phone, doc_type, reference_point, reference_point_back) VALUES (?, ?, ?, ?, ?, ?, ?)',
    [
      id,
      name,
      req.body.rg || '',
      req.body.phone || '',
      req.body.doc_type || inferDocType(req.body.rg),
      trimText(req.body.reference_point),
      trimText(req.body.reference_point_back),
    ],
  );
  await markDistinct(query, id, req.body.distinct_from);
  res.json(await get('SELECT * FROM people WHERE id = ?', [id]));
}));

app.put('/api/people/:id', asyncRoute(async (req, res) => {
  const name = trimText(req.body?.name);
  if (!name) return res.status(400).json({ error: 'O nome é obrigatório.' });
  const result = await run(
    'UPDATE people SET name = ?, rg = ?, phone = ?, doc_type = ?, reference_point = ?, reference_point_back = ? WHERE id = ?',
    [
      name,
      req.body.rg || '',
      req.body.phone || '',
      req.body.doc_type || inferDocType(req.body.rg),
      trimText(req.body.reference_point),
      trimText(req.body.reference_point_back),
      req.params.id,
    ],
  );
  if (!result.changes) return res.status(404).json({ error: 'Pessoa não encontrada.' });
  await run('UPDATE passengers SET name = ?, rg = ?, phone = ? WHERE person_id = ?', [
    name,
    req.body.rg || '',
    req.body.phone || '',
    req.params.id,
  ]);
  await markDistinct(query, req.params.id, req.body.distinct_from);
  res.json(await get('SELECT * FROM people WHERE id = ?', [req.params.id]));
}));

app.delete('/api/people/:id', asyncRoute(async (req, res) => {
  const person = await get('SELECT id FROM people WHERE id = ?', [req.params.id]);
  if (!person) return res.status(404).json({ error: 'Pessoa não encontrada.' });
  await run('DELETE FROM passengers WHERE person_id = ?', [req.params.id]);
  await run('DELETE FROM people WHERE id = ?', [req.params.id]);
  await forgetPerson(query, req.params.id);
  await dropEmptyGroups(query);
  res.json({ ok: true });
}));

app.get('/api/trips/:tripId/passengers', asyncRoute(async (req, res) => {
  const rows = await all(
    `
      SELECT ${SEAT_COLUMNS}
      FROM passengers p
      JOIN people pe ON pe.id = p.person_id
      WHERE p.trip_id = ?
      ORDER BY p.created_at ASC, p.id ASC
    `,
    [req.params.tripId],
  );
  res.json(rows.map(mapSeat));
}));

app.get('/api/trips/:tripId/groups', asyncRoute(async (req, res) => {
  res.json(await readGroups(query, req.params.tripId));
}));

app.put('/api/trips/:tripId/groups', seatRoute((q, req) => saveGroup(q, req.params.tripId, req.body)));
app.post('/api/trips/:tripId/groups/reset', seatRoute((q, req) => resetGroup(q, req.params.tripId, req.body?.id)));

app.post('/api/trips/:tripId/passengers', asyncRoute((req, res) => withSeatLock(async () => {
  const tripId = req.params.tripId;
  let personId = req.body?.person_id;
  const isPaid = req.body?.is_paid ? 1 : 0;
  const name = trimText(req.body?.name);

  if (!personId && !name) {
    return res.status(400).json({ error: 'Escolha uma pessoa ou informe o nome.' });
  }
  if (personId) {
    const known = await get('SELECT id FROM people WHERE id = ?', [personId]);
    if (!known) return res.status(404).json({ error: 'Pessoa não encontrada.' });
  }

  // Antes de cadastrar: sem vaga, não pode sobrar um cadastro solto.
  try {
    await assertSeatAvailable(tripId, personId);
  } catch (error) {
    return res.status(error.status || 500).json({ error: error.message });
  }

  if (!personId) {
    personId = uuidv4();
    await run(
      'INSERT INTO people (id, name, rg, phone, doc_type, reference_point, reference_point_back) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [
        personId,
        name,
        req.body.rg || '',
        req.body.phone || '',
        req.body.doc_type || inferDocType(req.body.rg),
        trimText(req.body.reference_point),
        trimText(req.body.reference_point_back),
      ],
    );
    await markDistinct(query, personId, req.body.distinct_from);
  }

  const dropped = await get(
    'SELECT id FROM passengers WHERE trip_id = ? AND person_id = ? AND is_cancelled = 1',
    [tripId, personId],
  );
  if (dropped) {
    // Quem tinha desistido e voltou: reativa o mesmo lugar como Reserva e mantém o pagamento já marcado.
    await run("UPDATE passengers SET is_cancelled = 0, attendance = 'reserva' WHERE id = ?", [dropped.id]);
    return res.json(await seatById(dropped.id));
  }

  const person = await get('SELECT * FROM people WHERE id = ?', [personId]);
  const seatId = uuidv4();
  await run(
    `INSERT INTO passengers (id, trip_id, person_id, name, rg, phone, is_paid, is_cancelled, attendance)
     VALUES (?, ?, ?, ?, ?, ?, ?, 0, 'reserva')`,
    [seatId, tripId, personId, person.name, person.rg || '', person.phone || '', isPaid],
  );
  res.json(await seatById(seatId));
})));

app.patch('/api/passengers/:id/payment', asyncRoute(async (req, res) => {
  const result = await run('UPDATE passengers SET is_paid = ? WHERE id = ?', [
    req.body?.is_paid ? 1 : 0,
    req.params.id,
  ]);
  if (!result.changes) return res.status(404).json({ error: 'Lugar não encontrado.' });
  res.json({ success: true });
}));

app.patch('/api/passengers/:id/flag', asyncRoute(async (req, res) => {
  const result = await run('UPDATE passengers SET is_flagged = ? WHERE id = ?', [
    req.body?.is_flagged ? 1 : 0,
    req.params.id,
  ]);
  if (!result.changes) return res.status(404).json({ error: 'Lugar não encontrado.' });
  res.json({ success: true });
}));

/** Troca o status do lugar. Sair de Cancelado precisa de vaga livre, igual a colocar uma pessoa nova. */
async function setSeatAttendance(req, res, attendance) {
  if (!ATTENDANCE.includes(attendance)) {
    return res.status(400).json({ error: 'Status inválido.' });
  }
  const seat = await get(
    'SELECT id, trip_id, is_cancelled, attendance FROM passengers WHERE id = ?',
    [req.params.id],
  );
  if (!seat) return res.status(404).json({ error: 'Lugar não encontrado.' });

  const isCancelled = attendance === 'cancelado' ? 1 : 0;
  if (seat.is_cancelled === 1 && !isCancelled) {
    try {
      await assertSeatAvailable(seat.trip_id, null);
    } catch (error) {
      const message =
        error.status === 400
          ? 'Não há vaga livre. Aumente as vagas da viagem para colocar esta pessoa de volta.'
          : error.message;
      return res.status(error.status || 500).json({ error: message });
    }
  }

  await run('UPDATE passengers SET is_cancelled = ?, attendance = ? WHERE id = ?', [
    isCancelled,
    attendance,
    req.params.id,
  ]);
  res.json({ success: true, attendance, is_cancelled: Boolean(isCancelled) });
}

app.patch('/api/passengers/:id/attendance', asyncRoute((req, res) => withSeatLock(
  () => setSeatAttendance(req, res, req.body?.attendance),
)));

// Rota antiga (Vai / Não vai): continua funcionando para quem ainda está com a tela velha aberta.
app.patch('/api/passengers/:id/cancel', asyncRoute((req, res) => withSeatLock(async () => {
  if (!req.body?.is_cancelled) {
    const seat = await get('SELECT is_cancelled, attendance FROM passengers WHERE id = ?', [req.params.id]);
    // Já estava na viagem: não troca Confirmado ou Sem resposta por Reserva.
    if (seat && seat.is_cancelled === 0) {
      return res.json({ success: true, attendance: seat.attendance, is_cancelled: false });
    }
  }
  return setSeatAttendance(req, res, req.body?.is_cancelled ? 'cancelado' : 'reserva');
})));

app.delete('/api/passengers/:id', asyncRoute(async (req, res) => {
  const result = await run('DELETE FROM passengers WHERE id = ?', [req.params.id]);
  await dropEmptyGroups(query);
  if (!result.changes) return res.status(404).json({ error: 'Lugar não encontrado.' });
  res.json({ success: true });
}));

const distPath = path.join(__dirname, 'dist');
if (fs.existsSync(distPath)) {
  app.use(express.static(distPath));
  app.use((req, res, next) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') return next();
    if (req.path.startsWith('/api')) return next();
    res.sendFile(path.join(distPath, 'index.html'));
  });
}

const PORT = Number(process.env.PORT) || 3005;

setupDatabase()
  .then(() => {
    app.listen(PORT, '0.0.0.0', () => {
      console.log(`Servidor rodando na porta ${PORT} (acessível na rede local)`);
      const ips = Object.values(os.networkInterfaces())
        .flat()
        .filter((item) => item && item.family === 'IPv4' && !item.internal)
        .map((item) => item.address);
      for (const ip of ips) {
        console.log(`  http://${ip}:${PORT}`);
      }
    });
  })
  .catch((err) => {
    console.error('Erro ao preparar o banco', err);
    process.exit(1);
  });
