import { useCallback, useEffect, useState } from 'react';
import {
  ArrowUpCircle,
  Download,
  Eye,
  EyeOff,
  FileSpreadsheet,
  GraduationCap,
  RotateCcw,
  Search,
  UserCheck,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import {
  executeStudentLifecycle,
  exportStudentsCsvFile,
  fetchStudents,
  previewStudentLifecycle,
  promoteStudentBatch,
  restoreStudentAccount,
} from '../../api/adminApi';
import { fetchDepartments } from '../../api/departmentsApi';
import Avatar from '../ui/Avatar';
import Badge from '../ui/Badge';
import Button from '../ui/Button';
import Card, { CardContent } from '../ui/Card';
import EmptyState from '../ui/EmptyState';
import { Input, Select, Textarea } from '../ui/Input';
import Modal from '../ui/Modal';
import { TableSkeleton } from '../ui/Skeleton';

const LIFECYCLE_BADGE = {
  active: 'success',
  graduated: 'purple',
  suspended: 'warning',
  removed: 'danger',
};

const REMOVAL_OPTIONS = [
  { value: 'deactivate', label: '1. Deactivate (no login, notes kept as-is)' },
  { value: 'former_student', label: '2. Remove access, show notes as "Former student"' },
  { value: 'transfer_to_department', label: '3. Remove access & transfer notes to department' },
  { value: 'permanent_delete', label: '4. Permanently delete personal data (30-day restore window)' },
];

export default function StudentLifecycleSection() {
  const { user } = useAuth();
  const toast = useToast();
  const isSuperAdmin = user?.role === 'super_admin';

  const [students, setStudents] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [revealedIds, setRevealedIds] = useState({});

  const [deptFilter, setDeptFilter] = useState('');
  const [batchFilter, setBatchFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [selectedIds, setSelectedIds] = useState([]);

  // Action Wizard / Modal state
  const [wizardOpen, setWizardOpen] = useState(false);
  const [wizardMode, setWizardMode] = useState('selected'); // 'selected' | 'batch' | 'csv'
  const [wizardForm, setWizardForm] = useState({
    batch: String(new Date().getFullYear()),
    departmentId: '',
    csvText: '',
    csvFile: null,
    targetLifecycle: 'graduated',
    removalMode: 'deactivate',
    notesAction: 'anonymise',
    confirmationText: '',
  });
  const [previewData, setPreviewData] = useState(null);
  const [executing, setExecuting] = useState(false);

  // Promote Batch Modal
  const [promoteOpen, setPromoteOpen] = useState(false);
  const [promoteForm, setPromoteForm] = useState({
    batch: String(new Date().getFullYear()),
    departmentId: '',
    incrementSemesters: '1',
  });

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const params = {
        ...(deptFilter ? { departmentId: deptFilter } : {}),
        ...(batchFilter ? { batch: batchFilter } : {}),
        ...(statusFilter !== 'all' ? { lifecycleStatus: statusFilter } : {}),
        ...(search.trim() ? { q: search.trim() } : {}),
      };
      const [stuList, deptList] = await Promise.all([
        fetchStudents(params),
        fetchDepartments().catch(() => []),
      ]);
      setStudents(stuList);
      setDepartments(deptList);
      setSelectedIds([]);
    } catch (err) {
      toast.error(err.response?.data?.error || 'Failed to load students.');
    } finally {
      setLoading(false);
    }
  }, [deptFilter, batchFilter, statusFilter, search, toast]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const toggleSelect = (id) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const toggleSelectAll = () => {
    if (selectedIds.length === students.length) {
      setSelectedIds([]);
    } else {
      setSelectedIds(students.map((s) => s.id));
    }
  };

  const openWizard = async (mode) => {
    setWizardMode(mode);
    setPreviewData(null);
    setWizardForm((prev) => ({
      ...prev,
      targetLifecycle: mode === 'batch' ? 'graduated' : prev.targetLifecycle,
      confirmationText: '',
      csvFile: null,
    }));
    setWizardOpen(true);

    if (mode === 'selected' && selectedIds.length > 0) {
      try {
        const preview = await previewStudentLifecycle({
          studentIds: selectedIds,
          targetLifecycle: wizardForm.targetLifecycle,
          removalMode: wizardForm.removalMode,
        });
        setPreviewData(preview);
      } catch {
        // User can trigger preview manually
      }
    }
  };

  const handlePreviewWizard = async () => {
    try {
      const payload =
        wizardMode === 'selected'
          ? {
              studentIds: selectedIds,
              targetLifecycle: wizardForm.targetLifecycle,
              removalMode: wizardForm.removalMode,
            }
          : wizardMode === 'batch'
            ? {
                batch: Number(wizardForm.batch),
                departmentId: isSuperAdmin && wizardForm.departmentId ? wizardForm.departmentId : undefined,
                targetLifecycle: wizardForm.targetLifecycle,
                removalMode: wizardForm.removalMode,
              }
            : {
                file: wizardForm.csvFile,
                csvText: wizardForm.csvText,
                targetLifecycle: wizardForm.targetLifecycle,
                removalMode: wizardForm.removalMode,
              };
      const preview = await previewStudentLifecycle(payload);
      setPreviewData(preview);
    } catch (err) {
      toast.error(err.response?.data?.error || 'Preview failed.');
    }
  };

  const handleExecuteWizard = async (e) => {
    e.preventDefault();
    if (wizardForm.confirmationText !== 'CONFIRM') {
      toast.error('Please type CONFIRM in capital letters to proceed.');
      return;
    }
    setExecuting(true);
    try {
      const payload =
        wizardMode === 'selected'
          ? {
              studentIds: selectedIds,
              targetLifecycle: wizardForm.targetLifecycle,
              removalMode: wizardForm.removalMode,
              notesAction: wizardForm.notesAction,
              confirmationText: wizardForm.confirmationText,
            }
          : wizardMode === 'batch'
            ? {
                batch: Number(wizardForm.batch),
                departmentId: isSuperAdmin && wizardForm.departmentId ? wizardForm.departmentId : undefined,
                targetLifecycle: wizardForm.targetLifecycle,
                removalMode: wizardForm.removalMode,
                notesAction: wizardForm.notesAction,
                confirmationText: wizardForm.confirmationText,
              }
            : {
                file: wizardForm.csvFile,
                csvText: wizardForm.csvText,
                targetLifecycle: wizardForm.targetLifecycle,
                removalMode: wizardForm.removalMode,
                notesAction: wizardForm.notesAction,
                confirmationText: wizardForm.confirmationText,
              };
      const res = await executeStudentLifecycle(payload);
      toast.success(`Updated ${res.affectedUsersCount} student(s) (${res.affectedNotesCount} notes affected).`);
      setWizardOpen(false);
      await loadData();
    } catch (err) {
      toast.error(err.response?.data?.error || 'Lifecycle action failed.');
    } finally {
      setExecuting(false);
    }
  };

  const handleRestore = async (student) => {
    try {
      await restoreStudentAccount(student.id);
      toast.success(`${student.name} restored to active access.`);
      await loadData();
    } catch (err) {
      toast.error(err.response?.data?.error || 'Restore failed.');
    }
  };

  const handlePromoteBatch = async (e) => {
    e.preventDefault();
    setExecuting(true);
    try {
      const res = await promoteStudentBatch({
        batch: Number(promoteForm.batch),
        departmentId: isSuperAdmin && promoteForm.departmentId ? promoteForm.departmentId : undefined,
        incrementSemesters: Number(promoteForm.incrementSemesters),
      });
      toast.success(`Promoted ${res.updatedCount} active student(s) in batch ${promoteForm.batch}.`);
      setPromoteOpen(false);
      await loadData();
    } catch (err) {
      toast.error(err.response?.data?.error || 'Batch promotion failed.');
    } finally {
      setExecuting(false);
    }
  };

  const handleExportCsv = async () => {
    try {
      await exportStudentsCsvFile({
        ...(deptFilter ? { departmentId: deptFilter } : {}),
        ...(batchFilter ? { batch: batchFilter } : {}),
        ...(statusFilter !== 'all' ? { lifecycleStatus: statusFilter } : {}),
      });
      toast.success('Student CSV exported.');
    } catch {
      toast.error('Failed to export student CSV.');
    }
  };

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <Card>
        <CardContent className="space-y-4 p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-2">
              <Button size="sm" onClick={() => openWizard('batch')}>
                <GraduationCap className="h-4 w-4" />
                Graduate This Batch
              </Button>
              <Button variant="secondary" size="sm" onClick={() => openWizard('csv')}>
                <FileSpreadsheet className="h-4 w-4" />
                CSV Graduate / Remove
              </Button>
              <Button variant="secondary" size="sm" onClick={() => setPromoteOpen(true)}>
                <ArrowUpCircle className="h-4 w-4 text-[#22D3EE]" />
                Promote Batch
              </Button>
              <Button variant="secondary" size="sm" onClick={handleExportCsv}>
                <Download className="h-4 w-4" />
                Export CSV
              </Button>
            </div>

            {selectedIds.length > 0 && (
              <Button variant="danger" size="sm" onClick={() => openWizard('selected')}>
                Action Selected ({selectedIds.length})
              </Button>
            )}
          </div>

          <div className="grid gap-3 md:grid-cols-4">
            <Input
              id="lifecycle-search"
              aria-label="Search students"
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name or reg no..."
              leftSlot={<Search className="h-4 w-4" />}
              className="py-2 text-xs"
            />

            {isSuperAdmin && (
              <Select
                id="lifecycle-dept"
                aria-label="Filter by department"
                value={deptFilter}
                onChange={(e) => setDeptFilter(e.target.value)}
                className="py-2 text-xs"
              >
                <option value="">All Departments</option>
                {departments.map((d) => (
                  <option key={d._id} value={d._id}>
                    {d.code} — {d.name}
                  </option>
                ))}
              </Select>
            )}

            <Input
              id="lifecycle-batch"
              aria-label="Filter by batch year"
              type="number"
              placeholder="Batch year (e.g. 2024)"
              value={batchFilter}
              onChange={(e) => setBatchFilter(e.target.value)}
              className="py-2 text-xs"
            />

            <Select
              id="lifecycle-status"
              aria-label="Filter by lifecycle status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="py-2 text-xs"
            >
              <option value="all">All Lifecycle Statuses</option>
              <option value="active">Active</option>
              <option value="graduated">Graduated</option>
              <option value="suspended">Suspended</option>
              <option value="removed">Removed</option>
            </Select>
          </div>
        </CardContent>
      </Card>

      {/* Students Table */}
      {loading ? (
        <TableSkeleton rows={5} />
      ) : students.length === 0 ? (
        <EmptyState
          icon={UserCheck}
          title="No students match these filters"
          description="Try clearing the batch or status filter."
        />
      ) : (
        <Card className="overflow-hidden">
          <div className="max-h-[540px] overflow-auto">
            <table className="min-w-full divide-y divide-subtle text-sm">
              <thead className="sticky top-0 z-10 border-b border-subtle bg-surface/95 text-left text-xs font-semibold uppercase tracking-wider text-secondary backdrop-blur">
                <tr>
                  <th className="px-4 py-3.5">
                    <input
                      type="checkbox"
                      aria-label="Select all students"
                      checked={students.length > 0 && selectedIds.length === students.length}
                      onChange={toggleSelectAll}
                      className="accent-[#6366F1]"
                    />
                  </th>
                  <th className="px-4 py-3.5">Student</th>
                  <th className="px-4 py-3.5">Dept</th>
                  <th className="px-4 py-3.5">Batch / Sem</th>
                  <th className="px-4 py-3.5">Notes</th>
                  <th className="px-4 py-3.5">Lifecycle</th>
                  <th className="px-4 py-3.5 text-right">Restore</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-subtle">
                {students.map((s) => {
                  const revealed = Boolean(revealedIds[s.id]);
                  return (
                    <tr key={s.id} className="odd:bg-surface even:bg-raised/35 transition hover:bg-raised/70">
                      <td className="px-4 py-3.5">
                        <input
                          type="checkbox"
                          aria-label={`Select ${s.name}`}
                          checked={selectedIds.includes(s.id)}
                          onChange={() => toggleSelect(s.id)}
                          className="accent-[#6366F1]"
                        />
                      </td>
                      <td className="px-4 py-3.5">
                        <div className="flex items-center gap-3">
                          <Avatar name={s.name} size="sm" />
                          <div>
                            <div className="font-semibold text-primary">{s.name}</div>
                            <div className="flex items-center gap-1 font-mono text-xs text-secondary">
                              <span>
                                {revealed && s.registerNumber
                                  ? s.registerNumber
                                  : s.registerNumberMasked || '—'}
                              </span>
                              {s.registerNumber && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setRevealedIds((prev) => ({ ...prev, [s.id]: !prev[s.id] }))
                                  }
                                  aria-label={revealed ? 'Mask register number' : 'Reveal register number'}
                                  className="rounded p-0.5 hover:text-primary"
                                >
                                  {revealed ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                                </button>
                              )}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3.5">
                        <Badge
                          className="border-0 text-white"
                          style={{ backgroundColor: s.department?.accentColor || '#6366F1' }}
                        >
                          {s.department?.code}
                        </Badge>
                      </td>
                      <td className="px-4 py-3.5 text-xs text-secondary">
                        <div>Batch {s.batch || '—'}</div>
                        <div>Sem {s.currentSemester || 1} · Grad {s.expectedGraduationYear || '—'}</div>
                      </td>
                      <td className="px-4 py-3.5 text-xs font-semibold text-primary">
                        {s.notesCount || 0}
                      </td>
                      <td className="px-4 py-3.5">
                        <Badge variant={LIFECYCLE_BADGE[s.lifecycleStatus] || 'neutral'} className="capitalize">
                          {s.lifecycleStatus}
                        </Badge>
                        {s.removalMode && (
                          <p className="mt-1 text-[10px] text-secondary">
                            {s.removalMode.replace(/_/g, ' ')}
                          </p>
                        )}
                      </td>
                      <td className="px-4 py-3.5 text-right">
                        {s.canRestore ? (
                          <Button variant="secondary" size="sm" onClick={() => handleRestore(s)}>
                            <RotateCcw className="h-3.5 w-3.5 text-[#22C55E]" />
                            Restore
                          </Button>
                        ) : (
                          <span className="text-xs text-secondary">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* Lifecycle Wizard Modal */}
      <Modal
        open={wizardOpen}
        onClose={() => setWizardOpen(false)}
        title={
          wizardMode === 'batch'
            ? 'Graduate / Offboard Batch Wizard'
            : wizardMode === 'csv'
              ? 'CSV Graduate / Remove Students'
              : 'Manage Selected Students'
        }
        subtitle="Soft-deleted with a 30-day restore window. Sessions are revoked immediately."
        maxWidth="max-w-xl"
      >
        <form onSubmit={handleExecuteWizard} className="space-y-4">
          {wizardMode === 'batch' && (
            <div className="grid gap-4 sm:grid-cols-2">
              <Input
                id="wiz-batch"
                label="Admission Batch Year"
                type="number"
                required
                min={1990}
                max={2100}
                value={wizardForm.batch}
                onChange={(e) => {
                  setPreviewData(null);
                  setWizardForm({ ...wizardForm, batch: e.target.value });
                }}
              />
              {isSuperAdmin && (
                <Select
                  id="wiz-dept"
                  label="Department (optional)"
                  value={wizardForm.departmentId}
                  onChange={(e) => {
                    setPreviewData(null);
                    setWizardForm({ ...wizardForm, departmentId: e.target.value });
                  }}
                >
                  <option value="">All Departments</option>
                  {departments.map((d) => (
                    <option key={d._id} value={d._id}>
                      {d.code} — {d.name}
                    </option>
                  ))}
                </Select>
              )}
            </div>
          )}

          {wizardMode === 'csv' && (
            <div className="space-y-3">
              <input
                type="file"
                accept=".csv,text/csv"
                onChange={(e) => {
                  setPreviewData(null);
                  setWizardForm({ ...wizardForm, csvFile: e.target.files?.[0] || null });
                }}
                className="block w-full rounded-xl border border-subtle bg-page/70 px-3 py-2 text-xs text-primary"
              />
              <Textarea
                id="wiz-csv"
                label="Or Paste 16-Digit Register Numbers (one per line)"
                rows={3}
                value={wizardForm.csvText}
                onChange={(e) => {
                  setPreviewData(null);
                  setWizardForm({ ...wizardForm, csvText: e.target.value });
                }}
                placeholder="2403123456782053"
              />
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            <Select
              id="wiz-lifecycle"
              label="Target Status"
              value={wizardForm.targetLifecycle}
              onChange={(e) => setWizardForm({ ...wizardForm, targetLifecycle: e.target.value })}
            >
              <option value="graduated">Graduated</option>
              <option value="removed">Removed</option>
            </Select>

            <Select
              id="wiz-mode"
              label="Note & Data Handling"
              value={wizardForm.removalMode}
              onChange={(e) => setWizardForm({ ...wizardForm, removalMode: e.target.value })}
            >
              {REMOVAL_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </Select>
          </div>

          {wizardForm.removalMode === 'permanent_delete' && (
            <Select
              id="wiz-notes-action"
              label="What happens to their uploaded notes after 30-day purge?"
              value={wizardForm.notesAction}
              onChange={(e) => setWizardForm({ ...wizardForm, notesAction: e.target.value })}
            >
              <option value="anonymise">Anonymise notes (show as Deleted User)</option>
              <option value="delete">Permanently delete notes &amp; files</option>
            </Select>
          )}

          <div className="flex items-center justify-between rounded-xl border border-subtle bg-page/60 p-3.5">
            <div className="text-xs">
              {previewData ? (
                <p className="font-semibold text-primary">
                  Affected: <span className="text-[#22D3EE]">{previewData.affectedUsersCount}</span> student(s) ·{' '}
                  <span className="text-[#F59E0B]">{previewData.affectedNotesCount}</span> note(s)
                </p>
              ) : (
                <p className="text-secondary">Preview how many accounts &amp; notes will be affected.</p>
              )}
            </div>
            <Button variant="secondary" size="sm" onClick={handlePreviewWizard}>
              Preview Count
            </Button>
          </div>

          <Input
            id="wiz-confirm"
            label="Type CONFIRM to proceed"
            required
            value={wizardForm.confirmationText}
            onChange={(e) => setWizardForm({ ...wizardForm, confirmationText: e.target.value })}
            placeholder="CONFIRM"
          />

          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={() => setWizardOpen(false)}>
              Cancel
            </Button>
            <Button
              type="submit"
              variant="danger"
              loading={executing}
              disabled={wizardForm.confirmationText !== 'CONFIRM'}
            >
              Execute Action
            </Button>
          </div>
        </form>
      </Modal>

      {/* Promote Batch Modal */}
      <Modal
        open={promoteOpen}
        onClose={() => setPromoteOpen(false)}
        title="Promote Batch Semester / Year"
        subtitle="Advance active students to the next semester (capped at Semester 8)."
      >
        <form onSubmit={handlePromoteBatch} className="space-y-4">
          <Input
            id="prom-batch"
            label="Batch Admission Year"
            type="number"
            required
            min={1990}
            max={2100}
            value={promoteForm.batch}
            onChange={(e) => setPromoteForm({ ...promoteForm, batch: e.target.value })}
          />
          {isSuperAdmin && (
            <Select
              id="prom-dept"
              label="Department (optional)"
              value={promoteForm.departmentId}
              onChange={(e) => setPromoteForm({ ...promoteForm, departmentId: e.target.value })}
            >
              <option value="">All Departments</option>
              {departments.map((d) => (
                <option key={d._id} value={d._id}>
                  {d.code} — {d.name}
                </option>
              ))}
            </Select>
          )}
          <Select
            id="prom-inc"
            label="Promotion Step"
            value={promoteForm.incrementSemesters}
            onChange={(e) => setPromoteForm({ ...promoteForm, incrementSemesters: e.target.value })}
          >
            <option value="1">Next Semester (+1)</option>
            <option value="2">Next Academic Year (+2 Semesters)</option>
          </Select>

          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={() => setPromoteOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={executing}>
              Promote Students
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
