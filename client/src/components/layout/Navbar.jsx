import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Bell, CheckCheck, LogOut, Menu, Moon, Pin, Sparkles, Sun } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useTheme } from '../../context/ThemeContext';
import { useAnnouncementNotifications } from '../../context/AnnouncementContext';
import Avatar from '../ui/Avatar';

export default function Navbar({ onOpenMobileMenu }) {
  const { user, logout } = useAuth();
  const { isDark, toggleTheme } = useTheme();
  const { unreadCount, recentUnread, markRead, markAllRead } = useAnnouncementNotifications();
  const navigate = useNavigate();

  const [bellOpen, setBellOpen] = useState(false);
  const bellRef = useRef(null);

  useEffect(() => {
    if (!bellOpen) return undefined;
    const handleOutside = (e) => {
      if (bellRef.current && !bellRef.current.contains(e.target)) {
        setBellOpen(false);
      }
    };
    const handleKey = (e) => {
      if (e.key === 'Escape') setBellOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleKey);
    };
  }, [bellOpen]);

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  return (
    <header className="sticky top-0 z-30 border-b border-subtle bg-surface/80 backdrop-blur-xl">
      <div className="h-1 w-full brand-gradient" />
      <div className="flex h-16 items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onOpenMobileMenu}
            aria-label="Open navigation menu"
            className="rounded-xl border border-subtle bg-surface p-2 text-secondary transition hover:bg-raised hover:text-primary lg:hidden"
          >
            <Menu className="h-5 w-5" />
          </button>
          <div className="hidden items-center gap-2 sm:flex">
            <span className="h-2 w-2 rounded-full bg-[#22D3EE]" />
            <span className="text-xs font-medium text-secondary">
              Encrypted Academic Document Sharing
            </span>
          </div>
          <span className="font-display text-sm font-bold text-primary sm:hidden">
            DeptNotes
          </span>
        </div>

        <div className="flex items-center gap-2.5 sm:gap-3">
          {/* Notification Bell */}
          {user && (
            <div className="relative" ref={bellRef}>
              <button
                type="button"
                onClick={() => setBellOpen((prev) => !prev)}
                aria-label={`Notifications (${unreadCount} unread announcements)`}
                aria-expanded={bellOpen}
                className="relative inline-flex h-9 w-9 items-center justify-center rounded-xl border border-subtle bg-surface text-secondary transition duration-150 hover:bg-raised hover:text-primary"
              >
                <Bell className="h-4 w-4" />
                {unreadCount > 0 && (
                  <span className="absolute -right-1 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#EF4444] px-1 text-[10px] font-bold text-white shadow-sm">
                    {unreadCount > 9 ? '9+' : unreadCount}
                  </span>
                )}
              </button>

              {bellOpen && (
                <div className="absolute right-0 mt-2 w-80 rounded-2xl border border-subtle bg-surface p-3 shadow-2xl">
                  <div className="flex items-center justify-between border-b border-subtle pb-2">
                    <span className="font-display text-xs font-bold uppercase tracking-wider text-primary">
                      Announcements ({unreadCount} unread)
                    </span>
                    {unreadCount > 0 && (
                      <button
                        type="button"
                        onClick={() => markAllRead()}
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#4F46E5] hover:underline dark:text-[#22D3EE]"
                      >
                        <CheckCheck className="h-3 w-3" />
                        Mark all read
                      </button>
                    )}
                  </div>

                  {recentUnread.length === 0 ? (
                    <p className="py-6 text-center text-xs text-secondary">
                      You&apos;re all caught up on announcements.
                    </p>
                  ) : (
                    <ul className="mt-2 space-y-1.5">
                      {recentUnread.map((item) => (
                        <li key={item.id}>
                          <button
                            type="button"
                            onClick={async () => {
                              await markRead(item.id);
                              setBellOpen(false);
                              navigate('/announcements');
                            }}
                            className="w-full rounded-xl border border-subtle bg-page/60 p-2.5 text-left transition hover:bg-raised"
                          >
                            <div className="flex items-center gap-1.5 text-[10px] font-semibold">
                              {item.pinned && (
                                <span className="inline-flex items-center gap-0.5 text-[#8B5CF6]">
                                  <Pin className="h-3 w-3" />
                                  Pinned
                                </span>
                              )}
                              {item.priority === 'important' && (
                                <span className="inline-flex items-center gap-0.5 text-[#F59E0B]">
                                  <Sparkles className="h-3 w-3" />
                                  Important
                                </span>
                              )}
                              <span className="text-secondary">{item.departmentCode}</span>
                            </div>
                            <p className="mt-1 line-clamp-1 text-xs font-semibold text-primary">
                              {item.title}
                            </p>
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}

                  <Link
                    to="/announcements"
                    onClick={() => setBellOpen(false)}
                    className="mt-2 block rounded-xl bg-raised py-2 text-center text-xs font-semibold text-[#4F46E5] transition hover:brightness-110 dark:text-[#22D3EE]"
                  >
                    View all announcements
                  </Link>
                </div>
              )}
            </div>
          )}

          <button
            type="button"
            onClick={toggleTheme}
            aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
            title={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
            className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-subtle bg-surface text-secondary transition duration-150 hover:bg-raised hover:text-primary"
          >
            {isDark ? <Sun className="h-4 w-4 text-[#F59E0B]" /> : <Moon className="h-4 w-4 text-[#6366F1]" />}
          </button>

          {user && (
            <div className="flex items-center gap-3 pl-1">
              <Avatar name={user.name} size="sm" />
              <div className="hidden text-left sm:block">
                <p className="text-sm font-semibold leading-tight text-primary">
                  {user.name}
                </p>
                <div className="mt-0.5 flex items-center gap-1.5">
                  <span
                    className="inline-flex items-center rounded-full px-2 py-0 text-[10px] font-bold text-white"
                    style={{ backgroundColor: user.department?.accentColor || '#6366F1' }}
                  >
                    {user.department?.code}
                  </span>
                  <span className="text-[11px] font-semibold uppercase tracking-wide text-secondary">
                    {user.role.replace('_', ' ')}
                  </span>
                </div>
              </div>

              <button
                type="button"
                onClick={handleLogout}
                className="inline-flex items-center gap-1.5 rounded-xl border border-subtle bg-surface px-3 py-2 text-xs font-semibold text-primary transition duration-150 hover:bg-raised active:scale-[0.98]"
              >
                <LogOut className="h-4 w-4 text-secondary" />
                <span className="hidden sm:inline">Logout</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
