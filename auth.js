// ==========================================
// СИСТЕМА АККАУНТОВ
// Требует: firebase уже инициализирован в script.js
// ==========================================

const accountsRef = db.ref('accounts');
const ACCOUNT_API_BASE_URL = String(window.ACCOUNT_API_URL || '').replace(/\/+$/, '');

let accountSessionPromise = null;

async function accountApi(path, body, idToken) {
if (!ACCOUNT_API_BASE_URL) {
throw new Error('Сервис аккаунтов не настроен. Укажи адрес backend в account-config.js.');
}
const headers = { 'Content-Type': 'application/json' };
if (idToken) headers.Authorization = `Bearer ${idToken}`;
const response = await fetch(`${ACCOUNT_API_BASE_URL}${path}`, {
method: 'POST',
headers,
body: JSON.stringify(body || {})
});
let result;
try {
result = await response.json();
} catch (error) {
throw new Error(`Сервис аккаунтов вернул некорректный ответ (${response.status}).`);
}
if (!response.ok) throw new Error(result.error || `Ошибка сервиса аккаунтов (${response.status}).`);
return result;
}

async function establishAccountSession(result) {
if (!result || !result.customToken || !result.login || !result.catData) {
throw new Error('Сервис аккаунтов вернул неполные данные.');
}
await firebase.auth().setPersistence(firebase.auth.Auth.Persistence.LOCAL);
await firebase.auth().signInWithCustomToken(result.customToken);
localStorage.setItem('catData', JSON.stringify(result.catData));
localStorage.setItem('playerId', result.playerId || result.catData.playerId);
localStorage.setItem('numericId', result.numericId || result.catData.numericId || '00');
localStorage.setItem('currentLogin', result.login);
accountSessionPromise = null;
}

// ===== ЭКРАНЫ =====
function showStart() {
document.getElementById('start-screen').style.display = 'block';
document.getElementById('login-screen').style.display = 'none';
document.getElementById('character-creation').style.display = 'none';
}

function showLogin() {
document.getElementById('start-screen').style.display = 'none';
document.getElementById('login-screen').style.display = 'block';
document.getElementById('character-creation').style.display = 'none';
const err = document.getElementById('login-error');
if (err) err.textContent = '';
}

function showRegister() {
document.getElementById('start-screen').style.display = 'none';
document.getElementById('login-screen').style.display = 'none';
document.getElementById('character-creation').style.display = 'block';
const err = document.getElementById('register-error');
if (err) err.textContent = '';
}

// ===== ВХОД =====
async function loginAccount() {
const login = document.getElementById('loginName').value.trim().toLowerCase();
const password = document.getElementById('loginPass').value;
const errorEl = document.getElementById('login-error');

if (!login || !password) {
errorEl.textContent = 'Заполни все поля';
return;
}

try {
const result = await accountApi('/api/auth/login', { login, password });
await establishAccountSession(result);
window.location.href = 'profile.html';
} catch (error) {
errorEl.textContent = error.message;
}
}

// ===== РЕГИСТРАЦИЯ =====
async function saveCharacter() {
const login = document.getElementById('catLogin').value.trim().toLowerCase();
const password = document.getElementById('catPassword').value;
const errorEl = document.getElementById('register-error');

if (!login || !/^[a-z0-9_]{3,20}$/.test(login)) {
errorEl.textContent = 'Логин: 3-20 символов, латиница, цифры, _';
return;
}
if (!password || password.length < 8) {
errorEl.textContent = 'Пароль: минимум 8 символов';
return;
}
const name = document.getElementById('catName').value.trim();
if (!name || name.length < 2 || name.length > 20) {
errorEl.textContent = 'Имя кота: 2-20 символов';
return;
}

try {
const result = await accountApi('/api/auth/register', {
login,
password,
name,
gender: document.getElementById('catGender').value,
color: selectedColor,
eyes: selectedEyes,
pattern: selectedPattern
});
await establishAccountSession(result);
window.location.href = 'locations/forest.html';
} catch (error) {
errorEl.textContent = error.message;
}
}
// ===== АВТОСОХРАНЕНИЕ В FIREBASE =====
function saveAccount() {
const login = localStorage.getItem('currentLogin');
if (!login) return Promise.resolve(false);
if ((player.health || 0) <= 0) return Promise.resolve(false);
const currentUser = firebase.auth().currentUser;
if (!currentUser || currentUser.uid !== login) {
return Promise.reject(new Error('Нет действительной сессии аккаунта.'));
}
const currentLocation = typeof getCurrentLocation === 'function' ? getCurrentLocation() : 'Неизвестно';
if (currentLocation !== 'Неизвестно') player.location = currentLocation;
const accountRef = accountsRef.child(login);
return accountRef.once('value').then((snapshot) => {
const account = snapshot.val();
if (account && account.catData) {
player.role = account.catData.role || player.role;
if (!player.skin && account.catData.skin) player.skin = account.catData.skin;
}
localStorage.setItem('catData', JSON.stringify(player));
return accountRef.update({ catData: player });
}).then(() => true).catch((error) => {
console.error('Не удалось сохранить персонажа в аккаунт:', error);
throw error;
});
}

function getSavedGameLocation(catData) {
const locationMap = {
'Березовый лес-23': 'locations/birchfor.html',
'Березовый лес-25': 'locations/birchfor2.html',
'Березовый лес': 'locations/birchfor.html',
'Равнина-24': 'locations/plain.html',
'Равнина': 'locations/plain.html',
'Мокрый закуток-22': 'locations/wetnook.html',
'Мокрый закуток': 'locations/wetnook.html',
'Перелесок-21': 'locations/woodlands.html',
'Перелесок': 'locations/woodlands.html',
'Лес-01': 'locations/forest.html',
'Лес-04': 'locations/forest2.html',
'Река-02': 'locations/river.html',
'тропа': 'locations/path.html',
'центр': 'locations/centre.html',
'Бескрайние звёздные пустоши': 'locations/star-wastes.html',
'лужайка': 'locations/lawn.html',
'целитель': 'locations/healden.html',
'лидерская': 'locations/leaderden.html',
'старейшины': 'locations/elderden.html',
'ученики': 'locations/studentden.html',
'бревно': 'locations/driedlog.html',
'детская': 'locations/kitden.html',
'пещерка': 'locations/litlecawe.html',
'мховаяямка': 'locations/mossmink.html',
'скала': 'locations/sharprock.html',
'пещеры': 'locations/suncaves.html',
'воины': 'locations/warriorden.html',
'???': 'locations/moonstone.html',
'пещера трав-08': 'locations/herb-cave.html',
'Лагерь': 'locations/camp.html'
};
return locationMap[catData && catData.location] || 'locations/forest.html';
}

// ===== ЗАГРУЗКА СОХРАНЕНИЯ =====
function loadGame() {
const login = localStorage.getItem('currentLogin');
if (!login) {
alert('Войди в аккаунт, чтобы загрузить сохранение.');
return;
}
requireAccountSession().then((authorized) => {
if (!authorized) return;
return accountsRef.child(login).once('value').then((snapshot) => {
const account = snapshot.val();
if (!account || !account.catData) throw new Error('Сохранение не найдено.');
localStorage.setItem('catData', JSON.stringify(account.catData));
window.location.href = getSavedGameLocation(account.catData);
});
}).catch((error) => {
console.error('Не удалось загрузить сохранение:', error);
alert('Не удалось загрузить сохранение: ' + error.message);
});
}

// ===== ВЫХОД =====
function logoutAccount() {
if (confirm('Выйти из аккаунта?')) {
const finishLogout = async () => {
if (typeof myOnlineRef !== 'undefined' && myOnlineRef) {
try {
await myOnlineRef.remove();
} catch (error) {
console.warn('Не удалось удалить онлайн-запись при выходе:', error);
}
}
await firebase.auth().signOut();
localStorage.removeItem('currentLogin');
localStorage.removeItem('catData');
localStorage.removeItem('playerId');
localStorage.removeItem('numericId');
window.location.href = 'index.html';
};
if (typeof saveAccount === 'function') {
saveAccount().then(finishLogout).catch((error) => {
console.error('Не удалось сохранить персонажа перед выходом:', error);
if (confirm('Не удалось сохранить персонажа. Выйти без сохранения?')) finishLogout();
});
} else {
finishLogout();
}
}
}

// ===== ПРОВЕРКА АВТОРИЗАЦИИ ДЛЯ ЛОКАЦИЙ =====
function checkAuth() {
return requireAccountSession();
}

function requireAccountSession() {
if (accountSessionPromise) return accountSessionPromise;
const login = localStorage.getItem('currentLogin');
if (!login) {
window.location.replace('index.html');
return Promise.resolve(false);
}
accountSessionPromise = new Promise((resolve) => {
let unsubscribe = null;
unsubscribe = firebase.auth().onAuthStateChanged(async (user) => {
if (unsubscribe) unsubscribe();
if (!user || user.uid !== login) {
window.location.replace('index.html');
resolve(false);
return;
}
try {
await accountApi('/api/session', {}, await user.getIdToken());
resolve(true);
} catch (error) {
console.error('Проверка сессии не пройдена:', error);
alert(error.message);
window.location.replace('index.html');
resolve(false);
}
});
});
return accountSessionPromise;
}

async function updateAdminPanelButton() {
const button = document.getElementById('admin-panel-button');
if (!button) return;
try {
const user = firebase.auth().currentUser;
if (!user) return;
const result = await accountApi('/api/admin/status', {}, await user.getIdToken());
button.style.display = result.isAdmin ? 'block' : 'none';
} catch (error) {
console.error('Не удалось проверить права владельца:', error);
}
}

async function openAdminPanel() {
const user = firebase.auth().currentUser;
if (!user) {
alert('Сначала войди в аккаунт владельца.');
return;
}
try {
const result = await accountApi('/api/admin/status', {}, await user.getIdToken());
if (!result.isAdmin) throw new Error('Нет прав владельца.');
document.getElementById('admin-ban-modal').style.display = 'flex';
document.getElementById('admin-ban-error').textContent = '';
} catch (error) {
alert(error.message);
}
}

function closeAdminPanel() {
const modal = document.getElementById('admin-ban-modal');
if (modal) modal.style.display = 'none';
}

async function banAccount() {
const loginInput = document.getElementById('ban-login');
const reasonInput = document.getElementById('ban-reason');
const errorEl = document.getElementById('admin-ban-error');
const login = loginInput.value.trim().toLowerCase();
if (!login) {
errorEl.textContent = 'Укажи логин аккаунта.';
return;
}
if (!confirm(`Навсегда заблокировать и удалить аккаунт «${login}»? Это действие нельзя отменить.`)) return;
try {
const user = firebase.auth().currentUser;
if (!user) throw new Error('Сессия владельца завершилась. Войди снова.');
await accountApi('/api/admin/ban', {
login,
reason: reasonInput.value.trim()
}, await user.getIdToken());
errorEl.textContent = `Аккаунт «${login}» удалён и заблокирован без восстановления.`;
loginInput.value = '';
reasonInput.value = '';
} catch (error) {
errorEl.textContent = error.message;
}
}
// Автопроверка авторизации при загрузке (только для игровых локаций)
window.addEventListener('load', () => {
const page = window.location.pathname.split('/').pop();
if (page && !page.includes('index') && page !== '') {
checkAuth();
}
});
async function loadProfile() {
if (!(await requireAccountSession())) return;
const save = localStorage.getItem('catData');
if (!save) {
window.location.href = 'index.html';
return;
}
const p = JSON.parse(save);
document.getElementById('profile-name').textContent = p.name || '???';

// Тело кота
const catImg = document.getElementById('profile-cat');
if (catImg) catImg.src = p.skin || getCatImage(p.color || 'полосатый');

// Раскраска в профиле
let profPattern = document.getElementById('profile-pattern');
if (!profPattern) {
profPattern = document.createElement('img');
profPattern.id = 'profile-pattern';
profPattern.style.position = 'absolute';
profPattern.style.top = '0';
profPattern.style.left = '0';
profPattern.style.width = '300px';
profPattern.style.pointerEvents = 'none';
profPattern.style.zIndex = '1.5';
const wrap = document.querySelector('.profile-cat-wrapper');
if (wrap) wrap.appendChild(profPattern);
}
const patternSrc = getPatternImage(p.pattern || 'однотонный');
if (patternSrc) {
profPattern.src = patternSrc;
profPattern.style.display = 'block';
} else {
profPattern.style.display = 'none';
}

// Глаза
const eyesImg = document.getElementById('profile-eyes');
if (eyesImg) {
if (p.eyes && EYE_COLORS[p.eyes]) {
eyesImg.src = EYE_COLORS[p.eyes];
eyesImg.style.display = 'block';
} else {
eyesImg.style.display = 'none';
}
}

const star = p.role === 'предводитель' ? ' ★' : '';
document.getElementById('profile-title').textContent = `#${p.numericId || '00'} | ${p.role || 'котёнок'}${star}`;
document.getElementById('profile-moons').textContent = p.createdAt ? Math.floor((Date.now() - p.createdAt) / (1000 * 60 * 60 * 24)) : 0;
document.getElementById('profile-health').textContent = p.health !== undefined ? p.health : 100;
document.getElementById('profile-hunger').textContent = p.hunger !== undefined ? p.hunger : 50;
document.getElementById('profile-thirst').textContent = p.thirst !== undefined ? p.thirst : 50;
document.getElementById('profile-energy').textContent = p.energy !== undefined ? p.energy : 80;
document.getElementById('profile-level').textContent = p.level !== undefined ? p.level : 1;
document.getElementById('profile-strength').textContent = p.strength !== undefined ? p.strength : 10;
document.getElementById('profile-agility').textContent = p.agility !== undefined ? p.agility : 12;
updateAdminPanelButton();
}

function goToGame() {
loadGame();
}

window.addEventListener('load', () => {
if (document.getElementById('profile-name')) {
loadProfile();
}
});
// ===== ПРЕДПРОСМОТР ПЕРСОНАЖА =====
const CAT_COLORS = {
'рыжий': 'images/cat-red.png',
'серый': 'images/cat-gray.png',
'чёрный': 'images/cat-black.png',
'белый': 'images/cat-white.png',
'черепаховый': 'images/cat-tortoiseshell.png',
'полосатый': 'images/cat-tabby.png'
};

const EYE_COLORS = {
'янтарные': 'images/eyes-amber.png',
'зелёные': 'images/eyes-green.png',
'голубые': 'images/eyes-blue.png',
'жёлтые': 'images/eyes-yellow.png',
'синие': 'images/eyes-blue-dark.png',
'серые': 'images/eyes-gray.png',
'карие': 'images/eyes-brown.png'
};
let selectedColor = 'полосатый';
let selectedEyes = 'янтарные';

function buildColorOptions() {
const container = document.getElementById('color-options');
if (!container) return;
container.innerHTML = '';
Object.entries(CAT_COLORS).forEach(([key, path]) => {
const btn = document.createElement('button');
btn.className = 'option-btn' + (key === selectedColor ? ' selected' : '');
btn.onclick = () => selectColor(key);
btn.innerHTML = `<img src="${path}" alt="${key}">`;
container.appendChild(btn);
});
}

const EYE_COLORS_TEXT = ['янтарные', 'зелёные', 'голубые', 'жёлтые', 'синие', 'серые', 'карие'];
const PATTERN_TEXT = ['однотонный', 'полоски', 'розетки', 'пятна', 'мраморный', 'черепаший'];
let selectedPattern = 'однотонный';

// Карта: русское имя раскраски → английский ключ для файла
const PATTERN_KEYS = {
'однотонный': null,
'полоски': 'striped',
'розетки': 'rosette',
'пятна': 'spotted',
'мраморный': 'marble',
'черепаший': 'tortie'
};

// Карта: русский цвет → английский ключ
const COLOR_KEYS = {
'рыжий': 'red',
'серый': 'gray',
'чёрный': 'black',
'белый': 'white',
'черепаховый': 'tortoiseshell',
'полосатый': 'tabby'
};

function getCatImage(color) {
const colorKey = COLOR_KEYS[color] || 'tabby';
return `images/cat-${colorKey}.png`;
}

function getPatternImage(pattern) {
const patternKey = PATTERN_KEYS[pattern];
if (!patternKey) return null;
return `images/pattern-${patternKey}.png`;
}

// Получить путь картинки кота по цвету и раскраске
function getCatPatternImage(color, pattern) {
const colorKey = COLOR_KEYS[color] || 'tabby';
const patternKey = PATTERN_KEYS[pattern];
if (!patternKey) return `images/cat-${colorKey}.png`;
return `images/cat-${colorKey}-${patternKey}.png`;
}
function buildEyesOptions() {
const container = document.getElementById('eyes-options');
if (!container) return;
container.innerHTML = '';
EYE_COLORS_TEXT.forEach(color => {
const btn = document.createElement('button');
btn.className = 'eye-option-btn' + (color === selectedEyes ? ' selected' : '');
btn.textContent = color;
btn.onclick = () => selectEyes(color);
container.appendChild(btn);
});
}

function selectColor(color) {
selectedColor = color;
buildColorOptions();
updatePreview();
}

function selectEyes(eyes) {
selectedEyes = eyes;
buildEyesOptions();
updatePreview();
}

function updatePreview() {
const previewCat = document.getElementById('preview-cat');
const previewPattern = document.getElementById('preview-pattern');
const previewEyes = document.getElementById('preview-eyes');
const previewName = document.getElementById('preview-name');
const previewTitle = document.getElementById('preview-title');

if (previewCat) previewCat.src = getCatImage(selectedColor);
if (previewPattern) {
const patternSrc = getPatternImage(selectedPattern);
if (patternSrc) {
previewPattern.src = patternSrc;
previewPattern.style.display = 'block';
} else {
previewPattern.style.display = 'none';
}
}
if (previewEyes) previewEyes.src = EYE_COLORS[selectedEyes] || EYE_COLORS['янтарные'];

const nameInput = document.getElementById('catName');
const roleInput = document.getElementById('catRole');
if (previewName) previewName.textContent = (nameInput && nameInput.value) || 'Имя кота';
if (previewTitle) previewTitle.textContent =
((roleInput && roleInput.value) || 'котёнок') + ' • ' + selectedPattern;
}
// Живое обновление при вводе имени/роли
document.addEventListener('DOMContentLoaded', () => {
buildColorOptions();
buildEyesOptions();
buildPatternOptions();

const nameInput = document.getElementById('catName');
const roleInput = document.getElementById('catRole');
if (nameInput) nameInput.addEventListener('input', updatePreview);
if (roleInput) roleInput.addEventListener('change', updatePreview);

updatePreview();
});