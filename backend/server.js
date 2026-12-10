'use strict';

const http = require('node:http');
const crypto = require('node:crypto');
const { promisify } = require('node:util');
const admin = require('firebase-admin');

const pbkdf2 = promisify(crypto.pbkdf2);
const PORT = Number(process.env.PORT) || 3000;
const DATABASE_URL = process.env.FIREBASE_DATABASE_URL;
const ADMIN_LOGIN = String(process.env.ADMIN_LOGIN || '').trim().toLowerCase();
const PASSWORD_ITERATIONS = 310000;
const PASSWORD_BYTES = 32;
const PASSWORD_SALT_BYTES = 16;
const MAX_BODY_BYTES = 32768;

if (!DATABASE_URL || !process.env.FIREBASE_SERVICE_ACCOUNT_JSON) {
  throw new Error('Set FIREBASE_DATABASE_URL and FIREBASE_SERVICE_ACCOUNT_JSON.');
}

const serviceAccount = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT_JSON);
admin.initializeApp({
  credential: admin.credential.cert(serviceAccount),
  databaseURL: DATABASE_URL
});

const database = admin.database();
const server = http.createServer(handleRequest);

server.listen(PORT, () => {
  console.log(`Account API listening on port ${PORT}`);
});

function sendJson(response, status, payload) {
  response.writeHead(status, {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Authorization, Content-Type',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Cache-Control': 'no-store',
    'Content-Type': 'application/json; charset=utf-8'
  });
  response.end(JSON.stringify(payload));
}

function readJson(request) {
  return new Promise((resolve, reject) => {
    let body = '';
    let tooLarge = false;
    request.setEncoding('utf8');
    request.on('data', (chunk) => {
      if (tooLarge) return;
      body += chunk;
      if (Buffer.byteLength(body, 'utf8') > MAX_BODY_BYTES) {
        tooLarge = true;
        body = '';
      }
    });
    request.on('end', () => {
      if (tooLarge) {
        reject(Object.assign(new Error('Запрос слишком большой.'), { status: 413 }));
        return;
      }
      try {
        resolve(body ? JSON.parse(body) : {});
      } catch {
        reject(Object.assign(new Error('Некорректный JSON.'), { status: 400 }));
      }
    });
    request.on('error', reject);
  });
}

function validLogin(login) {
  return typeof login === 'string' && /^[a-z0-9_]{3,20}$/.test(login);
}

function normalizeLogin(login) {
  return typeof login === 'string' ? login.trim().toLowerCase() : '';
}

function publicError(message, status) {
  return Object.assign(new Error(message), { status });
}

function requireObject(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw publicError('Некорректные данные запроса.', 400);
  }
  return input;
}

async function hashPassword(password, salt = crypto.randomBytes(PASSWORD_SALT_BYTES)) {
  const hash = await pbkdf2(password, salt, PASSWORD_ITERATIONS, PASSWORD_BYTES, 'sha256');
  return {
    algorithm: 'pbkdf2-sha256',
    iterations: PASSWORD_ITERATIONS,
    salt: salt.toString('hex'),
    hash: hash.toString('hex')
  };
}

async function verifyPassword(password, record) {
  if (!record || record.algorithm !== 'pbkdf2-sha256' ||
      typeof record.salt !== 'string' || typeof record.hash !== 'string') {
    return false;
  }
  const salt = Buffer.from(record.salt, 'hex');
  const expected = Buffer.from(record.hash, 'hex');
  if (salt.length !== PASSWORD_SALT_BYTES || expected.length !== PASSWORD_BYTES) return false;
  const actual = await pbkdf2(password, salt, PASSWORD_ITERATIONS, PASSWORD_BYTES, 'sha256');
  return crypto.timingSafeEqual(actual, expected);
}

function validateCredentials(login, password) {
  if (!validLogin(login)) throw publicError('Логин: 3-20 символов, латиница, цифры и _.', 400);
  if (typeof password !== 'string' || password.length < 8 || password.length > 128) {
    throw publicError('Пароль должен содержать от 8 до 128 символов.', 400);
  }
}

function createCatData(input, login, playerId, numericId) {
  const name = typeof input.name === 'string' ? input.name.trim() : '';
  if (name.length < 2 || name.length > 20) {
    throw publicError('Имя кота должно содержать от 2 до 20 символов.', 400);
  }
  const gender = input.gender === 'she-cat' ? 'she-cat' : 'tom';
  const color = typeof input.color === 'string' ? input.color.slice(0, 40) : 'полосатый';
  const eyes = typeof input.eyes === 'string' ? input.eyes.slice(0, 40) : 'янтарные';
  const pattern = typeof input.pattern === 'string' ? input.pattern.slice(0, 40) : 'однотонный';
  return {
    name,
    gender,
    color,
    eyes,
    pattern,
    role: login === ADMIN_LOGIN ? 'предводитель' : 'котёнок',
    numericId,
    login,
    playerId,
    health: 500,
    hunger: 1000,
    energy: 2000,
    thirst: 1500,
    level: 0,
    strength: 0,
    agility: 0,
    inventory: [],
    posX: 300,
    posY: 400,
    createdAt: Date.now(),
    condition: {
      temperature: 38.5,
      pulse: 140,
      blood: 5,
      oxygen: 98,
      brokenBones: [],
      pain: 0,
      infection: 0,
      poison: 0,
      diseases: []
    }
  };
}

async function issueSession(login) {
  return admin.auth().createCustomToken(login, { login });
}

async function deleteFirebaseUser(uid) {
  try {
    await admin.auth().deleteUser(uid);
  } catch (error) {
    if (error.code !== 'auth/user-not-found') throw error;
  }
}

async function registerAccount(input) {
  requireObject(input);
  const login = normalizeLogin(input.login);
  const password = input.password;
  validateCredentials(login, password);

  const [userSnapshot, accountSnapshot, banSnapshot] = await Promise.all([
    database.ref(`_authUsers/${login}`).once('value'),
    database.ref(`accounts/${login}`).once('value'),
    database.ref(`bans/${login}`).once('value')
  ]);
  if (banSnapshot.exists()) throw publicError('Этот аккаунт заблокирован без возможности восстановления.', 403);
  if (userSnapshot.exists() || accountSnapshot.exists()) throw publicError('Такой логин уже занят.', 409);

  const [passwordRecord, counterResult] = await Promise.all([
    hashPassword(password),
    database.ref('counter').transaction((current) => (Number(current) || 0) + 1)
  ]);
  if (!counterResult.committed) throw publicError('Не удалось создать номер персонажа.', 503);

  const numericId = String(counterResult.snapshot.val()).padStart(2, '0');
  const playerId = `player_${Date.now()}_${crypto.randomBytes(6).toString('hex')}`;
  const catData = createCatData(input, login, playerId, numericId);
  const authUserRef = database.ref(`_authUsers/${login}`);
  const accountRef = database.ref(`accounts/${login}`);
  const registration = await authUserRef.transaction((current) => {
    return current === null ? passwordRecord : undefined;
  });
  if (!registration.committed) throw publicError('Такой логин уже занят.', 409);

  try {
    await accountRef.set({ playerId, numericId, catData });
    const customToken = await issueSession(login);
    return { customToken, login, playerId, numericId, catData };
  } catch (error) {
    await Promise.all([authUserRef.remove(), accountRef.remove()]);
    throw error;
  }
}

async function loginAccount(input) {
  requireObject(input);
  const login = normalizeLogin(input.login);
  const password = input.password;
  validateCredentials(login, password);
  const [userSnapshot, accountSnapshot, banSnapshot] = await Promise.all([
    database.ref(`_authUsers/${login}`).once('value'),
    database.ref(`accounts/${login}`).once('value'),
    database.ref(`bans/${login}`).once('value')
  ]);
  if (banSnapshot.exists()) throw publicError('Этот аккаунт заблокирован без возможности восстановления.', 403);
  const user = userSnapshot.val();
  const account = accountSnapshot.val();
  if (!user || !account || !account.catData || !(await verifyPassword(password, user))) {
    throw publicError('Неверный логин или пароль.', 401);
  }
  if ((account.catData.health || 0) <= 0) throw publicError('Этот персонаж мёртв.', 403);
  const customToken = await issueSession(login);
  return {
    customToken,
    login,
    playerId: account.playerId,
    numericId: account.numericId || account.catData.numericId || '00',
    catData: account.catData
  };
}

async function authenticate(request) {
  const header = request.headers.authorization || '';
  const match = /^Bearer\s+(.+)$/i.exec(header);
  if (!match) throw publicError('Требуется войти в аккаунт.', 401);
  let decoded;
  try {
    decoded = await admin.auth().verifyIdToken(match[1], true);
  } catch {
    throw publicError('Сессия истекла. Войди в аккаунт снова.', 401);
  }
  if (!decoded.uid || (await database.ref(`bans/${decoded.uid}`).once('value')).exists()) {
    throw publicError('Этот аккаунт заблокирован без возможности восстановления.', 403);
  }
  return decoded;
}

async function handleRequest(request, response) {
  if (request.method === 'OPTIONS') {
    response.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Headers': 'Authorization, Content-Type',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS'
    });
    response.end();
    return;
  }

  const url = new URL(request.url, `http://${request.headers.host || 'localhost'}`);
  try {
    if (request.method === 'GET' && url.pathname === '/api/health') {
      sendJson(response, 200, { ok: true });
      return;
    }

    if (request.method !== 'POST') {
      sendJson(response, 404, { error: 'Адрес не найден.' });
      return;
    }

    const body = await readJson(request);
    if (url.pathname === '/api/auth/register') {
      sendJson(response, 201, await registerAccount(body));
      return;
    }
    if (url.pathname === '/api/auth/login') {
      sendJson(response, 200, await loginAccount(body));
      return;
    }

    const decoded = await authenticate(request);
    if (url.pathname === '/api/session') {
      const account = await database.ref(`accounts/${decoded.uid}`).once('value');
      if (!account.exists()) throw publicError('Сохранение аккаунта не найдено.', 401);
      sendJson(response, 200, { ok: true, login: decoded.uid });
      return;
    }
    if (url.pathname === '/api/admin/status') {
      sendJson(response, 200, { isAdmin: Boolean(ADMIN_LOGIN && decoded.uid === ADMIN_LOGIN) });
      return;
    }
    if (url.pathname === '/api/admin/ban') {
      if (!ADMIN_LOGIN || decoded.uid !== ADMIN_LOGIN) throw publicError('Нет прав владельца.', 403);
      requireObject(body);
      const targetLogin = normalizeLogin(body.login);
      if (!validLogin(targetLogin)) throw publicError('Укажи корректный логин.', 400);
      if (targetLogin === ADMIN_LOGIN) throw publicError('Нельзя заблокировать аккаунт владельца.', 400);
      const accountRef = database.ref(`accounts/${targetLogin}`);
      const accountSnapshot = await accountRef.once('value');
      const playerId = accountSnapshot.val() && accountSnapshot.val().playerId;
      const banRecord = {
        at: Date.now(),
        by: decoded.uid,
        reason: typeof body.reason === 'string' ? body.reason.trim().slice(0, 200) : ''
      };
      await database.ref(`bans/${targetLogin}`).set(banRecord);
      await Promise.all([
        accountRef.remove(),
        database.ref(`_authUsers/${targetLogin}`).remove(),
        deleteFirebaseUser(targetLogin),
        playerId ? database.ref(`online/${playerId}`).remove() : Promise.resolve()
      ]);
      sendJson(response, 200, { ok: true, login: targetLogin });
      return;
    }
    if (url.pathname === '/api/account/death') {
      const accountRef = database.ref(`accounts/${decoded.uid}`);
      const accountSnapshot = await accountRef.once('value');
      const account = accountSnapshot.val();
      await Promise.all([
        accountRef.remove(),
        database.ref(`_authUsers/${decoded.uid}`).remove(),
        account && account.playerId ? database.ref(`online/${account.playerId}`).remove() : Promise.resolve()
      ]);
      await deleteFirebaseUser(decoded.uid);
      sendJson(response, 200, { ok: true });
      return;
    }
    sendJson(response, 404, { error: 'Адрес не найден.' });
  } catch (error) {
    const status = Number.isInteger(error.status) ? error.status : 500;
    if (status >= 500) console.error('Account API request failed:', error);
    sendJson(response, status, { error: status === 500 ? 'Внутренняя ошибка сервера.' : error.message });
  }
}
