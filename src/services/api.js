// src/services/api.js
import AsyncStorage from '@react-native-async-storage/async-storage';

/**
 * BASE URL del backend
 * - In produzione (o quando compili per il telefono): usa l'ENV EXPO_PUBLIC_API_BASE
 * - In locale su Android emulator: http://10.0.2.2:4000
 * - In locale su iOS simulator/dispositivo: http://localhost:4000
 *
 * Consigliato: crea un file .env alla radice del progetto con:
 *   EXPO_PUBLIC_API_BASE=https://grupy-backend.onrender.com
 */
export const API_BASE =
  process.env.EXPO_PUBLIC_API_BASE?.trim() ||
  'https://grupy-backend.onrender.com';

// Helpers token
export async function getStoredToken() {
  const t = await AsyncStorage.getItem('authToken');
  return t ? t.replace(/"/g, '') : null;
}
export async function setStoredToken(token) {
  if (token) await AsyncStorage.setItem('authToken', token);
  else await AsyncStorage.removeItem('authToken');
}

// Client fetch base
async function apiFetch(path, { method = 'GET', body, token, headers = {} } = {}) {
  const auth = token || (await getStoredToken());
  const res = await fetch(`${API_BASE}${path}`, {
    method,
    headers: {
      ...(body && !(body instanceof FormData) ? { 'Content-Type': 'application/json' } : {}),
      ...(auth ? { Authorization: `Bearer ${auth}` } : {}),
      ...headers,
    },
    body: body && !(body instanceof FormData) ? JSON.stringify(body) : body,
  });

  // prova a decodificare JSON se possibile
  let data = null;
  const text = await res.text();
  try { data = text ? JSON.parse(text) : null; } catch { data = text; }

  if (!res.ok) {
    const msg = (data && data.error) || (typeof data === 'string' ? data : `HTTP ${res.status}`);
    throw new Error(msg);
  }
  return data;
}

/* =========================
   AUTH
   ========================= */

export async function apiRegister({ username, password }) {
  const data = await apiFetch('/api/users/register', {
    method: 'POST',
    body: { username, password },
  });
  // Salvo il token per compat con LoginScreen/RegisterScreen
  if (data?.token) await setStoredToken(data.token);
  return data; // { token, user }
}

export async function apiLogin({ username, password }) {
  const data = await apiFetch('/api/users/login', {
    method: 'POST',
    body: { username, password },
  });
  if (data?.token) await setStoredToken(data.token);
  return data; // { token, user }
}

export async function apiGetMe(token) {
  return apiFetch('/api/users/me', { token });
}

export async function apiUpdateMe(token, payload) {
  return apiFetch('/api/users/me', {
    method: 'PUT',
    token,
    body: payload,
  });
}

/* =========================
   GRUPPI / NOTIFICHE / VOTI
   (usati da HomeScreen)
   ========================= */

export async function apiFetchGroups(token) {
  return apiFetch('/api/groups', { token });
}

export async function apiCreateGroup(payload, token) {
  return apiFetch('/api/groups', {
    method: 'POST',
    token,
    body: payload,
  });
}

export async function apiJoinGroup(groupId, token) {
  return apiFetch(`/api/groups/${groupId}/join`, {
    method: 'POST',
    token,
  });
}

export async function apiLeaveGroup(groupId, token) {
  return apiFetch(`/api/groups/${groupId}/leave`, {
    method: 'POST',
    token,
  });
}

export async function apiFetchNotifications(token) {
  return apiFetch('/api/notifications', { token });
}

export async function apiMarkAllNotificationsRead(token) {
  return apiFetch('/api/notifications/mark-read', {
    method: 'POST',
    token,
    body: { all: true },
  });
}

export async function apiMarkOneNotificationRead(id, token) {
  return apiFetch('/api/notifications/mark-read', {
    method: 'POST',
    token,
    body: { id },
  });
}

export async function apiSubmitVotes(groupId, votes, imageUrl, token) {
  return apiFetch(`/api/groups/${groupId}/votes`, {
    method: 'POST',
    token,
    body: { votes, imageUrl },
  });
}

/* =========================
   UPLOAD IMMAGINI
   ========================= */

export async function apiUploadImage(localUri, token) {
  // Prepara FormData; il backend accetta campo "file"
  const form = new FormData();

  // Nome file & mime type ragionevoli
  const name = localUri.split('/').pop() || `photo_${Date.now()}.jpg`;
  const type = name.toLowerCase().endsWith('.png') ? 'image/png' : 'image/jpeg';

  // Su React Native, il file deve essere { uri, name, type }
  form.append('file', { uri: localUri, name, type });

  const auth = token || (await getStoredToken());
  const res = await fetch(`${API_BASE}/api/upload`, {
    method: 'POST',
    headers: {
      ...(auth ? { Authorization: `Bearer ${auth}` } : {}),
      // NON impostare 'Content-Type': multipart viene settato automaticamente
    },
    body: form,
  });

  const text = await res.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = text; }
  if (!res.ok) {
    const msg = (data && data.error) || (typeof data === 'string' ? data : `HTTP ${res.status}`);
    throw new Error(msg);
  }
  return data; // { url }
}
