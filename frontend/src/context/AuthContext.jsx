import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { apiRequest, getStoredToken, setStoredToken } from '../lib/api.js';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [token, setToken] = useState(() => getStoredToken());
  const [user, setUser] = useState(null);
  const [farms, setFarms] = useState([]);
  const [selectedFarmId, setSelectedFarmId] = useState(null);
  const [loading, setLoading] = useState(true);

  const loadFarmsForUser = useCallback(async (currentUser, activeToken) => {
    if (!currentUser || currentUser.mustChangePassword) {
      setFarms([]);
      setSelectedFarmId(null);
      return;
    }

    if (currentUser.role === 'super_admin') {
      const res = await apiRequest('/api/farms', { token: activeToken });
      const loadedFarms = res.farms || [];
      setFarms(loadedFarms);
      setSelectedFarmId((prev) => {
        if (prev && loadedFarms.some((f) => f.id === prev)) return prev;
        return loadedFarms[0]?.id || null;
      });
    } else if (currentUser.farmId) {
      const ownFarm = {
        id: currentUser.farmId,
        name: currentUser.farmName || 'Assigned Farm',
        locationLabel: currentUser.farmLocation || '',
        managersCanCreateStaff: Boolean(currentUser.managersCanCreateStaff)
      };
      setFarms([ownFarm]);
      setSelectedFarmId(currentUser.farmId);
    } else {
      setFarms([]);
      setSelectedFarmId(null);
    }
  }, []);

  const refreshFarms = useCallback(async () => {
    if (!user || !token) return;
    await loadFarmsForUser(user, token);
  }, [loadFarmsForUser, token, user]);

  useEffect(() => {
    let cancelled = false;

    async function bootstrap() {
      const existingToken = getStoredToken();

      if (existingToken) {
        try {
          const meRes = await apiRequest('/api/auth/me', {
            token: existingToken,
            skipRefresh: true
          });
          if (cancelled) return;
          setUser(meRes.user);
          setToken(existingToken);
          await loadFarmsForUser(meRes.user, existingToken);
          setLoading(false);
          return;
        } catch {
          // Access token expired; fall through to httpOnly refresh cookie check
        }
      }

      try {
        const refreshRes = await apiRequest('/api/auth/refresh', {
          method: 'POST',
          token: null,
          skipRefresh: true
        });
        if (cancelled) return;
        if (refreshRes?.token && refreshRes?.user) {
          setStoredToken(refreshRes.token);
          setToken(refreshRes.token);
          setUser(refreshRes.user);
          await loadFarmsForUser(refreshRes.user, refreshRes.token);
        } else {
          setStoredToken(null);
          setToken(null);
          setUser(null);
        }
      } catch {
        if (!cancelled) {
          setStoredToken(null);
          setToken(null);
          setUser(null);
          setFarms([]);
          setSelectedFarmId(null);
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    bootstrap();
    return () => {
      cancelled = true;
    };
  }, [loadFarmsForUser]);

  const signIn = useCallback(
    async (username, password, staySignedIn) => {
      const body = { username, password };
      if (typeof staySignedIn === 'boolean') {
        body.staySignedIn = staySignedIn;
      }
      const data = await apiRequest('/api/auth/login', {
        method: 'POST',
        body,
        token: null,
        skipRefresh: true
      });
      setStoredToken(data.token);
      setToken(data.token);
      setUser(data.user);
      await loadFarmsForUser(data.user, data.token);
      return data.user;
    },
    [loadFarmsForUser]
  );

  const changePassword = useCallback(
    async (currentPassword, newPassword) => {
      const data = await apiRequest('/api/auth/change-password', {
        method: 'POST',
        body: { currentPassword, newPassword },
        token
      });
      setStoredToken(data.token);
      setToken(data.token);
      setUser(data.user);
      await loadFarmsForUser(data.user, data.token);
      return data.user;
    },
    [loadFarmsForUser, token]
  );

  const signOut = useCallback(async () => {
    try {
      await apiRequest('/api/auth/logout', {
        method: 'POST',
        token: null,
        skipRefresh: true
      });
    } catch {
      // Always clear local session even if server is unreachable
    }
    setStoredToken(null);
    setToken(null);
    setUser(null);
    setFarms([]);
    setSelectedFarmId(null);
  }, []);

  const activeFarmId = user?.role === 'super_admin' ? selectedFarmId : user?.farmId || null;
  const activeFarm = useMemo(
    () => farms.find((f) => f.id === activeFarmId) || null,
    [farms, activeFarmId]
  );

  const canEdit = user?.role === 'super_admin' || user?.role === 'manager';
  const isSuperAdmin = user?.role === 'super_admin';

  const value = useMemo(
    () => ({
      token,
      user,
      farms,
      activeFarmId,
      activeFarm,
      setSelectedFarmId,
      refreshFarms,
      loading,
      canEdit,
      isSuperAdmin,
      signIn,
      changePassword,
      signOut
    }),
    [
      token,
      user,
      farms,
      activeFarmId,
      activeFarm,
      refreshFarms,
      loading,
      canEdit,
      isSuperAdmin,
      signIn,
      changePassword,
      signOut
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
