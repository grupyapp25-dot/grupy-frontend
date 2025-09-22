// services/api.js
import AsyncStorage from '@react-native-async-storage/async-storage';

const API_URL = process.env.EXPO_PUBLIC_API_URL || 'https://grupy-backend.onrender.com';

// --- helpers ---
async function fetchJson(url, options = {}) {
  const res = await fetch(url, options);
  let data = null;
  try { data = await res.json(); } catch {}
  if (!res.ok) {
    const msg = data?.error || `HTTP ${res.status}`;
    const err = new Error(msg);
    err.status = res.status;
    err.data = data;
    throw err;
  }
  return data;
}

export async function getAuthToken() {
  try { return await AsyncStorage.getItem('authToken'); } catch { return null; }
}
async function setAuthToken(token) {
  try { await AsyncStorage.setItem('authToken', token); } catch {}
}
export async function logout() {
  try { await AsyncStorage.removeItem('authToken'); } catch {}
}

// --- AUTH ---
export async function apiRegister({ username, password, email }) {
  const data = await fetchJson(`${API_URL}/api/users/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password, email }),
  });
  if (data?.token) await setAuthToken(data.token);
  return data;
}

export async function apiLogin({ username, password }) {
  const data = await fetchJson(`${API_URL}/api/users/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password }),
  });
  if (data?.token) await setAuthToken(data.token);
  return data;
}

export async function apiGetMe(token) {
  return fetchJson(`${API_URL}/api/users/me`, {
    headers: { Authorization: `Bearer ${token}` },
  });
}

export async function apiUpdateMe(token, payload) {
  return fetchJson(`${API_URL}/api/users/me`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify(payload),
  });
}

export async function apiCheckUsername(username) {
  const q = encodeURIComponent(username);
  return fetchJson(`${API_URL}/api/users/check-username?username=${q}`);
}

// --- EMAIL ---
export async function apiSendConfirmationEmail(payload) {
  const body = typeof payload === 'string' ? { email: payload } : payload;
  return fetchJson(`${API_URL}/api/users/send-confirmation`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

// --- GROUPS ---
export async function apiFetchGroups(token) {
  return fetchJson(`${API_URL}/api/groups`, {
    headers: { Authorization: `Bearer ${token}` },
  });
}

export async function apiJoinGroup(token, groupId) {
  return fetchJson(`${API_URL}/api/groups/${groupId}/join`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
  });
}

export async function apiLeaveGroup(token, groupId) {
  return fetchJson(`${API_URL}/api/groups/${groupId}/leave`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
  });
}

export async function apiVoteGroup(token, groupId, payload) {
  return fetchJson(`${API_URL}/api/groups/${groupId}/votes`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify(payload),
  });
}

// --- UPLOAD ---
export async function apiUploadImage(fileUri) {
  const form = new FormData();
  const nameGuess = fileUri.split('/').pop() || `upload_${Date.now()}.jpg`;
  const typeGuess = nameGuess.toLowerCase().endsWith('.png') ? 'image/png' : 'image/jpeg';
  form.append('file', { uri: fileUri, name: nameGuess, type: typeGuess });

  const res = await fetch(`${API_URL}/api/upload`, { method: 'POST', body: form });
  let data = {};
  try { data = await res.json(); } catch {}
  if (!res.ok) throw new Error(data?.error || `HTTP ${res.status}`);
  return data; // { url }
}
