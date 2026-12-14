import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  BookOpen,
  Building2,
  CheckCircle2,
  FileUp,
  FolderUp,
  Megaphone,
  Pin,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { fetchNotes } from '../api/notesApi';
import { fetchAnnouncements } from '../api/announcementsApi';
import Avatar from '../components/ui/Avatar';
import Badge from '../components/ui/Badge';
import Card, { CardContent, CardHeader } from '../components/ui/Card';
import { Skeleton } from '../components/ui/Skeleton';
import StatCard from '../components/ui/StatCard';
import FileTypeTile from '../components/notes/FileTypeTile';
import VisibilityBadge from '../components/notes/VisibilityBadge';

export default function DashboardPage() {
  const { user } = useAuth();
  const isAdmin = user?.role === 'hod' || user?.role === 'super_admin';
  const [notes, setNotes] = useState([]);
  const [announcements, setAnnouncements] = useState([]);
  const [loadingNotes, setLoadingNotes] = useState(true);

  useEffect(() => {
    Promise.all([
      fetchNotes().catch(() => []),
      fetchAnnouncements({ scope: 'feed' }).catch(() => []),
    ])
      .then(([notesList, annList]) => {
        setNotes(notesList);
        setAnnouncements(annList);
      })
      .finally(() => setLoadingNotes(false));
  }, []);

  const myUploadsCount = notes.filter((n) => n.isOwner).length;
  const recentNotes = notes.slice(0, 3);

  return (
    <div className="space-y-6">
      {/* Bold Hero Banner */}
      <div className="relative overflow-hidden rounded-2xl border border-subtle bg-gradient-to-br from-[#121A33] via-[#1E1B4B] to-[#312E81] p-6 text-white shadow-card sm:p-8">
        <div
          className="pointer-events-none absolute -right-12 -top-12 h-56 w-56 rounded-full bg-[#22D3EE]/15 blur-3xl"
          aria-hidden="true"
        />
        <div className="relative flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-start gap-4">
            <Avatar name={user.name} size="lg" />
            <div>
              <Badge
                style={{ backgroundColor: user.department?.accentColor || '#6366F1' }}
                className="border-0 text-white"
              >
                <Building2 className="h-3 w-3" />
                {user.department?.code} · {user.department?.name}
              </Badge>
              <h1 className="mt-2.5 font-display text-2xl font-bold tracking-tight sm:text-3xl">
                Welcome back, {user.name}
              </h1>
              <p className="mt-1 text-sm text-indigo-100/85">
                Access verified academic documents scoped to your department and permissions.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap gap-3">
            <Link
              to="/browse"
              className="inline-flex items-center gap-2 rounded-xl border border-white/20 bg-white/10 px-4 py-2.5 text-sm font-semibold text-white backdrop-blur transition duration-150 hover:bg-white/20 active:scale-[0.98]"
            >
              <BookOpen className="h-4 w-4 text-[#22D3EE]" />
              Browse Notes
            </Link>
            <Link
              to="/upload"
              className="inline-flex items-center gap-2 rounded-xl brand-gradient px-4 py-2.5 text-sm font-semibold text-white shadow-glow transition duration-150 hover:brightness-110 active:scale-[0.98]"
            >
              <FileUp className="h-4 w-4" />
              Upload Note
            </Link>
            {isAdmin && (
              <Link
                to="/admin"
                className="inline-flex items-center gap-2 rounded-xl border border-cyan-300/30 bg-[#22D3EE]/15 px-4 py-2.5 text-sm font-semibold text-[#22D3EE] transition duration-150 hover:bg-[#22D3EE]/25 active:scale-[0.98]"
              >
                <ShieldCheck className="h-4 w-4" />
                Admin Panel
              </Link>
            )}
          </div>
        </div>
      </div>

      {/* Colorful Stat Cards */}
      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4" aria-label="Account summary">
        <StatCard
          label="Account Status"
          value={user.status}
          subtext="httpOnly JWT & CSRF active"
          icon={CheckCircle2}
          accent="emerald"
        />
        <StatCard
          label="Department"
          value={user.department?.code || '—'}
          subtext={user.department?.name || 'Department scope'}
          icon={Building2}
          accent="cyan"
        />
        <StatCard
          label="Role Permissions"
          value={user.role.replace('_', ' ')}
          subtext="Server-enforced RBAC"
          icon={ShieldCheck}
          accent="amber"
        />
        <StatCard
          label="My Uploads"
          value={myUploadsCount}
          subtext={`Across ${notes.length} accessible notes`}
          icon={FolderUp}
          accent="indigo"
          loading={loadingNotes}
        />
      </section>

      {/* Recent Accessible Notes */}
      <Card>
        <CardHeader
          accent
          title="Recent Accessible Notes"
          subtitle="Latest study material available to your account"
          action={
            <Link
              to="/browse"
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#4F46E5] hover:underline dark:text-[#22D3EE]"
            >
              View all notes
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          }
        />
        <CardContent>
          {loadingNotes ? (
            <div className="grid gap-4 md:grid-cols-3">
              {[0, 1, 2].map((i) => (
                <Skeleton key={i} className="h-36 w-full rounded-2xl" />
              ))}
            </div>
          ) : recentNotes.length === 0 ? (
            <div className="py-8 text-center">
              <p className="text-sm text-secondary">
                No notes uploaded yet. Start by uploading your first PDF, PowerPoint, or Word note.
              </p>
              <Link
                to="/upload"
                className="mt-4 inline-flex items-center gap-2 rounded-xl brand-gradient px-4 py-2 text-xs font-semibold text-white shadow-glow"
              >
                <FileUp className="h-4 w-4" />
                Upload First Note
              </Link>
            </div>
          ) : (
            <div className="grid gap-4 md:grid-cols-3">
              {recentNotes.map((note) => (
                <Link
                  key={note.id}
                  to={`/notes/${note.id}`}
                  className="group rounded-2xl border border-subtle bg-page/50 p-4 transition duration-150 hover:-translate-y-0.5 hover:bg-raised"
                >
                  <div className="flex items-center justify-between gap-2">
                    <FileTypeTile extension={note.file.extension} />
                    <VisibilityBadge visibility={note.visibility} />
                  </div>
                  <h3 className="mt-3.5 line-clamp-1 font-display text-sm font-bold text-primary group-hover:text-[#6366F1] dark:group-hover:text-[#22D3EE]">
                    {note.title}
                  </h3>
                  <p className="mt-1 text-xs text-secondary">
                    {note.subject} · Sem {note.semester} · {note.department?.code}
                  </p>
                </Link>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Pinned & Important Announcements */}
      <Card>
        <CardHeader
          accent
          title="Latest Announcements"
          subtitle="Pinned and important notices for your department"
          action={
            <Link
              to="/announcements"
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#4F46E5] hover:underline dark:text-[#22D3EE]"
            >
              Open Announcements
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          }
        />
        <CardContent>
          {loadingNotes ? (
            <Skeleton className="h-24 w-full rounded-2xl" />
          ) : announcements.length === 0 ? (
            <p className="py-4 text-center text-sm text-secondary">
              No active announcements at the moment.
            </p>
          ) : (
            <div className="space-y-3">
              {announcements.slice(0, 3).map((item) => (
                <Link
                  key={item.id}
                  to="/announcements"
                  className={`flex flex-col gap-2 rounded-2xl border border-subtle p-4 transition hover:bg-raised sm:flex-row sm:items-center sm:justify-between ${
                    !item.isRead ? 'border-l-4 border-l-[#22D3EE] bg-raised/35' : 'bg-page/40'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {item.pinned && (
                        <Badge variant="brand">
                          <Pin className="h-3 w-3" />
                          Pinned
                        </Badge>
                      )}
                      {item.priority === 'important' && (
                        <Badge variant="warning">
                          <Sparkles className="h-3 w-3" />
                          Important
                        </Badge>
                      )}
                      {!item.isRead && <Badge variant="info">Unread</Badge>}
                      <Badge variant="neutral">
                        <Megaphone className="h-3 w-3" />
                        {item.isGlobal ? 'All Depts' : item.department?.code}
                      </Badge>
                    </div>
                    <h3 className="mt-1.5 truncate font-display text-sm font-bold text-primary">
                      {item.title}
                    </h3>
                    <p className="mt-0.5 line-clamp-1 text-xs text-secondary">{item.message}</p>
                  </div>
                  <span className="shrink-0 text-xs text-secondary">
                    {new Date(item.publishedAt || item.createdAt).toLocaleDateString()}
                  </span>
                </Link>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
