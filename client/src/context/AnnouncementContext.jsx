import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  fetchUnreadAnnouncements,
  markAllAnnouncementsRead,
  markAnnouncementRead,
} from '../api/announcementsApi';
import { useAuth } from './AuthContext';

const AnnouncementContext = createContext(null);

export function AnnouncementProvider({ children }) {
  const { user } = useAuth();
  const [unreadCount, setUnreadCount] = useState(0);
  const [recentUnread, setRecentUnread] = useState([]);

  const refreshUnread = useCallback(async () => {
    if (!user) {
      setUnreadCount(0);
      setRecentUnread([]);
      return;
    }
    try {
      const data = await fetchUnreadAnnouncements();
      setUnreadCount(data.unreadCount || 0);
      setRecentUnread(data.recentUnread || []);
    } catch {
      // Keep previous state on transient network error
    }
  }, [user]);

  useEffect(() => {
    refreshUnread();
  }, [refreshUnread]);

  const markRead = useCallback(
    async (id) => {
      await markAnnouncementRead(id);
      await refreshUnread();
    },
    [refreshUnread]
  );

  const markAllRead = useCallback(async () => {
    await markAllAnnouncementsRead();
    await refreshUnread();
  }, [refreshUnread]);

  return (
    <AnnouncementContext.Provider
      value={{
        unreadCount,
        recentUnread,
        refreshUnread,
        markRead,
        markAllRead,
      }}
    >
      {children}
    </AnnouncementContext.Provider>
  );
}

export function useAnnouncementNotifications() {
  const ctx = useContext(AnnouncementContext);
  if (!ctx) {
    throw new Error('useAnnouncementNotifications must be used inside AnnouncementProvider');
  }
  return ctx;
}
