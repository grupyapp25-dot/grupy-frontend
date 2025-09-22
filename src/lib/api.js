// src/services/api.js
import AsyncStorage from '@react-native-async-storage/async-storage';

const BASE_URL =
  process.env.EXPO_PUBLIC_API_BASE_URL?.replace(/\/+$/, '') ||
  'https://grupy-backend.onrender.com';

// Helper fetch
async function http(path, { method = 'GET', token, json, headers } = {}) {
  const h = {
    Accept: 'application/json',
    ...(json ? { 'Content-Type': 'application/json' } : {}),
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(headers || {}),
  };
  const res = await fetch(`${BASE_URL}${path}`, {
    method,
    headers: h,
    ...(json ? { body: JSON.stringify(json) } : {}),
  });
  const text = await res.text();
  let data;
  try { data = text ? JSON.parse(text) : null; } catch { data = text; }

  if (!res.ok) {
    const msg = (data && (data.error || data.message)) || `HTTP ${res.status}`;
    throw new Error(msg);
  }
  return data;
}

// Token da storage se non passato
async function withToken(fn) {
  const t = await AsyncStorage.getItem('authToken');
  if (!t) throw new Error('Non autenticato');
  return fn(t);
}

// --- Endpoints ---
export async function apiLogin({ username, password }) {
  return http('/api/users/login', { method: 'POST', json: { username, password } });
}

export async function apiRegister({ username, password }) {
  return http('/api/users/register', { method: 'POST', json: { username, password } });
}

export async function apiGetMe(token) {
  return http('/api/users/me', { token });
}

export async function apiUpdateMe(payload) {
  return withToken((t) => http('/api/users/me', { method: 'PUT', token: t, json: payload }));
}

export async function apiGetGroups() {
  return withToken((t) => http('/api/groups', { token: t }));
}

export async function apiCreateGroup(payload) {
  return withToken((t) => http('/api/groups', { method: 'POST', token: t, json: payload }));
}

export async function apiJoinGroup(id) {
  return withToken((t) => http(`/api/groups/${id}/join`, { method: 'POST', token: t }));
}

export async function apiLeaveGroup(id) {
  return withToken((t) => http(`/api/groups/${id}/leave`, { method: 'POST', token: t }));
}

export async function apiSendVotes(id, payload) {
  return withToken((t) => http(`/api/groups/${id}/votes`, { method: 'POST', token: t, json: payload }));
}

export async function apiGetNotifications() {
  return withToken((t) => http('/api/notifications', { token: t }));
}

export async function apiMarkNotifications({ id, all }) {
  return withToken((t) =>
    http('/api/notifications/mark-read', { method: 'POST', token: t, json: { id, all } })
  );
}

// Upload immagine (usa /api/upload del tuo backend — storage effimero)
export async function apiUploadImage(uri) {
  const token = await AsyncStorage.getItem('authToken');
  if (!token) throw new Error('Non autenticato');

  const form = new FormData();
  // Nota: in Expo serve type e name
  form.append('file', { uri, type: 'image/jpeg', name: 'upload.jpg' });

  const res = await fetch(`${BASE_URL}/api/upload`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: form,
  });

  const text = await res.text();
  let data;
  try { data = text ? JSON.parse(text) : null; } catch { data = text; }
  if (!res.ok) {
    const msg = (data && (data.error || data.message)) || `HTTP ${res.status}`;
    throw new Error(msg);
  }
  return data; // { url }
}
