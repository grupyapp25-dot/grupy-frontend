// src/context/AuthContext.js
import React, { createContext, useEffect, useState, useCallback } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { apiLogin, apiGetMe } from '../services/api';

export const AuthContext = createContext({
  token: null,
  user: null,
  booting: true,
  login: async (_u, _p) => {},
  logout: async () => {},
  refreshMe: async () => {},
});

export function AuthProvider({ children }) {
  const [booting, setBooting] = useState(true);
  const [token, setToken] = useState(null);
  const [user, setUser] = useState(null);

  // All’avvio: leggo token e, se c’è, carico il profilo
  useEffect(() => {
    (async () => {
      try {
        const t = await AsyncStorage.getItem('authToken');
        if (t) {
          setToken(t);
          const me = await apiGetMe(t);
          if (me?.user) setUser(me.user);
        }
      } catch {}
      setBooting(false);
    })();
  }, []);

  const login = useCallback(async (username, password) => {
    const data = await apiLogin({ username, password });
    // Salvo e aggiorno stato
    await AsyncStorage.setItem('authToken', data.token);
    setToken(data.token);
    setUser(data.user || null);
    return data;
  }, []);

  const logout = useCallback(async () => {
    await AsyncStorage.removeItem('authToken');
    setToken(null);
    setUser(null);
  }, []);

  const refreshMe = useCallback(async () => {
    if (!token) return null;
    const me = await apiGetMe(token);
    if (me?.user) setUser(me.user);
    return me;
  }, [token]);

  return (
    <AuthContext.Provider value={{ token, user, booting, login, logout, refreshMe }}>
      {children}
    </AuthContext.Provider>
  );
}
