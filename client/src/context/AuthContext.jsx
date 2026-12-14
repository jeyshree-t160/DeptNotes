import { createContext, useContext, useEffect, useState, useCallback } from 'react';
import {
  fetchCurrentUser,
  initCsrf,
  loginUser,
  logoutUser,
  registerUser,
} from '../api/authApi';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  const applyDepartmentAccent = useCallback((currentUser) => {
    const color = currentUser?.department?.accentColor || '#6366F1';
    document.documentElement.style.setProperty('--dept-accent', color);
  }, []);

  const refreshSession = useCallback(async () => {
    try {
      await initCsrf();
      const data = await fetchCurrentUser();
      setUser(data.user);
      applyDepartmentAccent(data.user);
    } catch {
      setUser(null);
      applyDepartmentAccent(null);
    } finally {
      setLoading(false);
    }
  }, [applyDepartmentAccent]);

  useEffect(() => {
    refreshSession();
  }, [refreshSession]);

  const login = async (credentials) => {
    await initCsrf();
    const data = await loginUser(credentials);
    setUser(data.user);
    applyDepartmentAccent(data.user);
    return data.user;
  };

  const register = async (payload) => {
    await initCsrf();
    return registerUser(payload);
  };

  const logout = async () => {
    try {
      await logoutUser();
    } finally {
      setUser(null);
      applyDepartmentAccent(null);
    }
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        login,
        register,
        logout,
        refreshSession,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
