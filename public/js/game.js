// Game session: holds the signed token from the server and talks to the API.
const KEY = 'ecoparc.escape.token';
const NAME_KEY = 'ecoparc.escape.restoredBy';

const store = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch { /* private mode */ } },
};

let token = store.get(KEY);
let state = null;
const listeners = new Set();

export const getState = () => state;
export const getToken = () => token;
export const onChange = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };
const emit = () => listeners.forEach((fn) => fn(state));

export const restoredBy = () => store.get(NAME_KEY);
export const setRestoredBy = (n) => store.set(NAME_KEY, n);

async function request(method, url, body) {
  const res = await fetch(url, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  let json = {};
  try { json = await res.json(); } catch { /* empty */ }
  if (res.status === 401) { setToken(null); state = null; emit(); }
  if (!res.ok) throw Object.assign(new Error(json.error || `Erreur ${res.status}`), { status: res.status });
  if (json.token) setToken(json.token);
  if (json.state) { state = json.state; emit(); }
  return json;
}

function setToken(t) { token = t; store.set(KEY, t); }

export async function refresh() {
  if (!token) { state = null; emit(); return null; }
  try { state = await request('GET', '/api/escape/state'); } catch { state = null; }
  emit();
  return state;
}

export async function start() {
  setToken(null);
  store.set(NAME_KEY, null);
  const { token: t } = await request('POST', '/api/escape/start');
  setToken(t);
  return refresh();
}

export const login = (username, password) => request('POST', '/api/escape/p1/login', { username, password });
export const capture = () => request('GET', '/api/escape/p2/capture');
export const artifacts = () => request('GET', '/api/escape/p3/artifacts');
export const submit = (puzzle, answer) => request('POST', '/api/escape/submit', { puzzle, answer });
export const hint = (puzzle, level) => request('POST', '/api/escape/hint', { puzzle, level });
export const leaderboard = () => request('GET', '/api/escape/leaderboard');
export const joinLeaderboard = (name) => request('POST', '/api/escape/leaderboard', { name });
export const inventory = () => request('GET', '/api/inventory');
