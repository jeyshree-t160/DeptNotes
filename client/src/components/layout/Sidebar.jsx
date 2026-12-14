import { useEffect } from 'react';
import { NavLink } from 'react-router-dom';
import {
  BookOpen,
  FileUp,
  LayoutDashboard,
  Megaphone,
  ShieldCheck,
  UserCircle2,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useAnnouncementNotifications } from '../../context/AnnouncementContext';
import Avatar from '../ui/Avatar';

export default function Sidebar({ mobileOpen, onClose }) {
  const { user } = useAuth();
  const { unreadCount } = useAnnouncementNotifications();
  const isAdmin = user?.role === 'hod' || user?.role === 'super_admin';

  useEffect(() => {
    if (!mobileOpen) return undefined;
    const handleKey = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [mobileOpen, onClose]);

  const links = [
    { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { to: '/browse', label: 'Browse Notes', icon: BookOpen },
    { to: '/upload', label: 'Upload Note', icon: FileUp },
    { to: '/announcements', label: 'Announcements', icon: Megaphone, badge: unreadCount },
    { to: '/profile', label: 'Profile & Password', icon: UserCircle2 },
    ...(isAdmin ? [{ to: '/admin', label: 'Admin Panel', icon: ShieldCheck }] : []),
  ];

  const navContent = (
    <div className="flex h-full flex-col bg-[#0D1428]/95 text-[#F1F5F9] backdrop-blur-xl">
      <div className="flex h-16 items-center justify-between border-b border-white/10 px-5">
        <NavLink to="/dashboard" onClick={onClose} className="flex items-center gap-3">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl brand-gradient text-white shadow-glow">
            <BookOpen className="h-4 w-4" />
          </span>
          <div>
            <span className="block font-display text-base font-bold tracking-tight text-white">
              DeptNotes
            </span>
            <span className="block text-[11px] font-medium text-[#AAB4CC]">
              Academic Vault
            </span>
          </div>
        </NavLink>

        <button
          type="button"
          onClick={onClose}
          aria-label="Close navigation menu"
          className="rounded-lg p-1.5 text-[#AAB4CC] hover:bg-white/10 hover:text-white lg:hidden"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <nav className="flex-1 space-y-1.5 px-3 py-5" aria-label="Sidebar navigation">
        {links.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              onClick={onClose}
              className={({ isActive }) =>
                `flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition-all duration-150 ${
                  isActive
                    ? 'brand-gradient text-white shadow-glow'
                    : 'text-[#AAB4CC] hover:bg-[#1A2447] hover:text-white'
                }`
              }
            >
              <Icon className="h-4 w-4 shrink-0" />
              <span className="flex-1">{item.label}</span>
              {item.badge > 0 && (
                <span className="rounded-full bg-[#22D3EE] px-2 py-0.5 text-[10px] font-bold text-[#0B1020]">
                  {item.badge}
                </span>
              )}
            </NavLink>
          );
        })}
      </nav>

      {user && (
        <div className="border-t border-white/10 p-4">
          <div className="flex items-center gap-3 rounded-xl border border-white/10 bg-[#121A33]/90 p-3">
            <Avatar name={user.name} size="sm" />
            <div className="min-w-0 flex-1">
              <p className="truncate text-xs font-semibold text-white">{user.name}</p>
              <div className="mt-0.5 flex items-center gap-1.5">
                <span
                  className="inline-block h-2 w-2 rounded-full"
                  style={{ backgroundColor: user.department?.accentColor || '#22D3EE' }}
                />
                <span className="truncate text-[11px] font-medium text-[#AAB4CC]">
                  {user.department?.code} · {user.role.replace('_', ' ').toUpperCase()}
                </span>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );

  return (
    <>
      {/* Desktop persistent dark glass sidebar */}
      <aside className="hidden w-64 shrink-0 border-r border-white/10 bg-[#0D1428] lg:block">
        <div className="sticky top-0 h-screen">{navContent}</div>
      </aside>

      {/* Mobile slide-in drawer */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-40 flex lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Mobile navigation"
        >
          <div
            className="fixed inset-0 bg-[#050814]/75 backdrop-blur-sm"
            onClick={onClose}
            aria-hidden="true"
          />
          <aside className="relative z-50 flex w-72 max-w-[85vw] flex-col border-r border-white/10 shadow-2xl">
            {navContent}
          </aside>
        </div>
      )}
    </>
  );
}
