import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { api } from './api';

const AuthContext = createContext(null);

export const AuthProvider = ({ children }) => {
  const tokenRef = useRef(null);
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [userRole, setUserRole] = useState(null);

  const clearClientSession = useCallback(() => {
    tokenRef.current = null;
    api.setPortalToken(null);
    api.clearCache();
    setIsAuthenticated(false);
    setUserRole(null);
    try {
      const toRemove = [];
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (key && key.startsWith('biosync_') && key !== 'biosync_theme') {
          toRemove.push(key);
        }
      }
      toRemove.forEach((k) => localStorage.removeItem(k));
    } catch {
      // Ignore storage cleanup errors
    }
  }, []);

  useEffect(() => {
    clearClientSession();
    api.setOnUnauthorized(() => {
      clearClientSession();
    });
    return () => api.setOnUnauthorized(null);
  }, [clearClientSession]);

  const login = useCallback((role, token = null) => {
    if (!token || typeof token !== 'string') {
      throw new Error('Verified portal access token required.');
    }
    tokenRef.current = token;
    api.setPortalToken(token);
    api.clearCache();
    setIsAuthenticated(true);
    setUserRole(role);
  }, []);

  const logout = useCallback(async () => {
    const activeToken = tokenRef.current;
    if (activeToken) {
      try {
        await api.post('/auth/logout', undefined, {
          headers: { Authorization: `Bearer ${activeToken}` },
          skipAuth: true,
        });
      } catch {
        // Proceed with local session teardown even if backend is unreachable
      }
    }
    clearClientSession();
  }, [clearClientSession]);

  return (
    <AuthContext.Provider value={{ isAuthenticated, userRole, login, logout }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => useContext(AuthContext);
