import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ChevronLeft,
  ChevronRight,
  Download,
  FileText,
  RotateCcw,
  Search,
  Upload,
} from 'lucide-react';
import { fetchDepartments } from '../api/departmentsApi';
import { fetchNotes } from '../api/notesApi';
import FileTypeTile from '../components/notes/FileTypeTile';
import VisibilityBadge from '../components/notes/VisibilityBadge';
import AlertBanner from '../components/ui/AlertBanner';
import Badge from '../components/ui/Badge';
import Button from '../components/ui/Button';
import Card, { CardContent } from '../components/ui/Card';
import EmptyState from '../components/ui/EmptyState';
import { Input, Select } from '../components/ui/Input';
import { CardGridSkeleton } from '../components/ui/Skeleton';

const PAGE_SIZE = 9;

export default function BrowseNotesPage() {
  const [notes, setNotes] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [search, setSearch] = useState('');
  const [departmentFilter, setDepartmentFilter] = useState('all');
  const [subjectFilter, setSubjectFilter] = useState('');
  const [semesterFilter, setSemesterFilter] = useState('all');
  const [fileTypeFilter, setFileTypeFilter] = useState('all');
  const [page, setPage] = useState(1);

  useEffect(() => {
    Promise.all([fetchNotes(), fetchDepartments().catch(() => [])])
      .then(([notesList, deptsList]) => {
        setNotes(notesList);
        setDepartments(deptsList);
      })
      .catch((err) => setError(err.response?.data?.error || 'Failed to load notes.'))
      .finally(() => setLoading(false));
  }, []);

  const subjects = useMemo(() => {
    const set = new Set(notes.map((n) => n.subject).filter(Boolean));
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [notes]);

  const filteredNotes = useMemo(() => {
    const q = search.trim().toLowerCase();
    return notes.filter((n) => {
      if (departmentFilter !== 'all' && n.department?.code !== departmentFilter) {
        return false;
      }
      if (subjectFilter && n.subject !== subjectFilter) {
        return false;
      }
      if (semesterFilter !== 'all' && String(n.semester) !== semesterFilter) {
        return false;
      }
      if (fileTypeFilter !== 'all') {
        const ext = n.file?.extension?.toLowerCase() || '';
        if (fileTypeFilter === 'pdf' && ext !== '.pdf') return false;
        if (fileTypeFilter === 'ppt' && ext !== '.ppt' && ext !== '.pptx') return false;
        if (fileTypeFilter === 'doc' && ext !== '.doc' && ext !== '.docx') return false;
      }
      if (q) {
        const haystack = [n.title, n.subject, n.description, ...(n.tags || [])]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [notes, search, departmentFilter, subjectFilter, semesterFilter, fileTypeFilter]);

  useEffect(() => {
    setPage(1);
  }, [search, departmentFilter, subjectFilter, semesterFilter, fileTypeFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredNotes.length / PAGE_SIZE));
  const paginatedNotes = filteredNotes.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  const hasActiveFilters =
    Boolean(search.trim()) ||
    departmentFilter !== 'all' ||
    Boolean(subjectFilter) ||
    semesterFilter !== 'all' ||
    fileTypeFilter !== 'all';

  const resetFilters = () => {
    setSearch('');
    setDepartmentFilter('all');
    setSubjectFilter('');
    setSemesterFilter('all');
    setFileTypeFilter('all');
    setPage(1);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-primary sm:text-3xl">
            Browse Study Notes
          </h1>
          <p className="mt-1 text-sm text-secondary">
            Showing only documents your account is permitted to access.
          </p>
        </div>

        <Link
          to="/upload"
          className="inline-flex items-center justify-center gap-2 rounded-xl brand-gradient px-4 py-2.5 text-sm font-semibold text-white shadow-glow transition duration-150 hover:brightness-110 active:scale-[0.98]"
        >
          <Upload className="h-4 w-4" />
          Upload Note
        </Link>
      </div>

      {/* Search & Filter Controls */}
      <Card>
        <CardContent className="p-4 sm:p-5">
          <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-6">
            <div className="lg:col-span-2">
              <label htmlFor="notes-search" className="sr-only">
                Search notes
              </label>
              <Input
                id="notes-search"
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search title, subject, or tags..."
                leftSlot={<Search className="h-4 w-4" />}
              />
            </div>

            <Select
              id="filter-dept"
              aria-label="Filter by department"
              value={departmentFilter}
              onChange={(e) => setDepartmentFilter(e.target.value)}
            >
              <option value="all">All Departments</option>
              {departments.map((d) => (
                <option key={d._id} value={d.code}>
                  {d.code} — {d.name}
                </option>
              ))}
            </Select>

            <Select
              id="filter-subject"
              aria-label="Filter by subject"
              value={subjectFilter}
              onChange={(e) => setSubjectFilter(e.target.value)}
            >
              <option value="">All Subjects</option>
              {subjects.map((subj) => (
                <option key={subj} value={subj}>
                  {subj}
                </option>
              ))}
            </Select>

            <Select
              id="filter-sem"
              aria-label="Filter by semester"
              value={semesterFilter}
              onChange={(e) => setSemesterFilter(e.target.value)}
            >
              <option value="all">All Semesters</option>
              {[1, 2, 3, 4, 5, 6, 7, 8].map((s) => (
                <option key={s} value={String(s)}>
                  Semester {s}
                </option>
              ))}
            </Select>

            <Select
              id="filter-type"
              aria-label="Filter by file type"
              value={fileTypeFilter}
              onChange={(e) => setFileTypeFilter(e.target.value)}
            >
              <option value="all">All File Types</option>
              <option value="pdf">PDF (.pdf)</option>
              <option value="ppt">PowerPoint (.ppt/.pptx)</option>
              <option value="doc">Word (.doc/.docx)</option>
            </Select>
          </div>

          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-secondary">
            <span>
              Showing <strong className="text-primary">{filteredNotes.length}</strong>{' '}
              {filteredNotes.length === 1 ? 'note' : 'notes'}
            </span>
            {hasActiveFilters && (
              <button
                type="button"
                onClick={resetFilters}
                className="inline-flex items-center gap-1 font-semibold text-[#4F46E5] hover:underline dark:text-[#22D3EE]"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Reset filters
              </button>
            )}
          </div>
        </CardContent>
      </Card>

      <AlertBanner type="error" message={error} />

      {loading ? (
        <CardGridSkeleton count={6} />
      ) : paginatedNotes.length === 0 ? (
        <EmptyState
          icon={FileText}
          title={hasActiveFilters ? 'No matching notes found' : 'No notes available yet'}
          description={
            hasActiveFilters
              ? 'Try clearing or adjusting your search and filter criteria.'
              : 'Upload your first PDF, PowerPoint, or Word document to share with your department.'
          }
          action={
            hasActiveFilters ? (
              <Button variant="secondary" onClick={resetFilters}>
                <RotateCcw className="h-4 w-4" />
                Clear Filters
              </Button>
            ) : (
              <Link
                to="/upload"
                className="inline-flex items-center gap-2 rounded-xl brand-gradient px-4 py-2.5 text-sm font-semibold text-white shadow-glow"
              >
                <Upload className="h-4 w-4" />
                Upload Note
              </Link>
            )
          }
        />
      ) : (
        <>
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {paginatedNotes.map((note) => (
              <Link
                key={note.id}
                to={`/notes/${note.id}`}
                className="group flex flex-col justify-between rounded-2xl border border-subtle bg-surface p-5 shadow-card transition-all duration-200 hover:-translate-y-1 hover:border-[#6366F1]/40 hover:bg-raised/45"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <FileTypeTile extension={note.file.extension} />
                    <VisibilityBadge visibility={note.visibility} />
                  </div>

                  <h2 className="mt-4 line-clamp-2 font-display text-base font-bold text-primary transition group-hover:text-[#6366F1] dark:group-hover:text-[#22D3EE]">
                    {note.title}
                  </h2>

                  <div className="mt-2 flex flex-wrap items-center gap-1.5 text-xs text-secondary">
                    <Badge
                      className="border-0 text-white"
                      style={{ backgroundColor: note.department?.accentColor || '#6366F1' }}
                    >
                      {note.department?.code}
                    </Badge>
                    <span className="font-medium text-primary">{note.subject}</span>
                    <span>·</span>
                    <span>Sem {note.semester}</span>
                  </div>

                  {note.description && (
                    <p className="mt-2.5 line-clamp-2 text-xs leading-relaxed text-secondary">
                      {note.description}
                    </p>
                  )}

                  {note.tags?.length > 0 && (
                    <div className="mt-3 flex flex-wrap gap-1.5">
                      {note.tags.slice(0, 3).map((tag) => (
                        <span
                          key={tag}
                          className="rounded-lg border border-subtle bg-page/60 px-2 py-0.5 text-[11px] font-medium text-secondary"
                        >
                          #{tag}
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                <div className="mt-4 flex items-center justify-between border-t border-subtle pt-3 text-xs text-secondary">
                  <span className="truncate">By {note.owner?.name || 'Unknown'}</span>
                  <span className="inline-flex shrink-0 items-center gap-1 font-semibold text-primary">
                    <Download className="h-3.5 w-3.5 text-[#22D3EE]" />
                    {note.downloadCount}
                  </span>
                </div>
              </Link>
            ))}
          </div>

          {totalPages > 1 && (
            <nav
              className="flex items-center justify-between rounded-2xl border border-subtle bg-surface px-4 py-3 shadow-card"
              aria-label="Pagination"
            >
              <p className="text-xs text-secondary">
                Page <strong className="text-primary">{page}</strong> of{' '}
                <strong className="text-primary">{totalPages}</strong>
              </p>

              <div className="flex items-center gap-2">
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={page === 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                >
                  <ChevronLeft className="h-4 w-4" />
                  Prev
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={page === totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                >
                  Next
                  <ChevronRight className="h-4 w-4" />
                </Button>
              </div>
            </nav>
          )}
        </>
      )}
    </div>
  );
}
