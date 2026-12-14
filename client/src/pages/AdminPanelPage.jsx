import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Building2,
  Check,
  Eye,
  EyeOff,
  FileSpreadsheet,
  GraduationCap,
  Plus,
  Search,
  Settings,
  ShieldAlert,
  Trash2,
  UploadCloud,
  Users,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import {
  createRosterEntry,
  deleteRosterEntry,
  fetchAdminSettings,
  fetchAdminUsers,
  fetchRoster,
  importRosterCsv,
  updateAdminSettings,
  updateAdminUserStatus,
} from '../api/adminApi';
import { createDepartment, fetchDepartments, updateDepartment } from '../api/departmentsApi';
import AlertBanner from '../components/ui/AlertBanner';
import StudentLifecycleSection from '../components/admin/StudentLifecycleSection';
import Avatar from '../components/ui/Avatar';
import Badge from '../components/ui/Badge';
import Button from '../components/ui/Button';
import Card, { CardContent, CardHeader } from '../components/ui/Card';
import EmptyState from '../components/ui/EmptyState';
import { Input, Select, Textarea } from '../components/ui/Input';
import { TableSkeleton } from '../components/ui/Skeleton';

const STATUS_BADGE = {
  active: 'success',
  pending: 'warning',
  suspended: 'danger',
};

export default function AdminPanelPage() {
  const { user } = useAuth();
  const toast = useToast();
  const isSuperAdmin = user?.role === 'super_admin';

  const [activeTab, setActiveTab] = useState('users');
  const [statusFilter, setStatusFilter] = useState('pending');
  const [userSearch, setUserSearch] = useState('');
  const [users, setUsers] = useState([]);
  const [revealedIds, setRevealedIds] = useState({});

  const [departments, setDepartments] = useState([]);
  const [rosterEntries, setRosterEntries] = useState([]);
  const [rosterSearch, setRosterSearch] = useState('');
  const [rosterForm, setRosterForm] = useState({
    registerNumber: '',
    name: '',
    departmentId: '',
    batch: String(new Date().getFullYear()),
  });
  const [csvFile, setCsvFile] = useState(null);
  const [csvText, setCsvText] = useState('');
  const [importSummary, setImportSummary] = useState(null);
  const [savingRoster, setSavingRoster] = useState(false);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [newDept, setNewDept] = useState({ code: '', name: '', accentColor: '#6366F1' });
  const [creatingDept, setCreatingDept] = useState(false);
  const [settings, setSettings] = useState({ watermarkEnabled: false, envDefaultWatermarkEnabled: false });
  const [savingSettings, setSavingSettings] = useState(false);

  const toggleReveal = (id) => {
    setRevealedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const loadUsers = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = statusFilter === 'all' ? {} : { status: statusFilter };
      const data = await fetchAdminUsers(params);
      setUsers(data);
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to load users.');
    } finally {
      setLoading(false);
    }
  }, [statusFilter]);

  const loadDepartments = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await fetchDepartments(isSuperAdmin);
      setDepartments(data);
      if (data.length > 0) {
        setRosterForm((prev) => ({
          ...prev,
          departmentId: prev.departmentId || user?.department?.id || data[0]._id,
        }));
      }
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to load departments.');
    } finally {
      setLoading(false);
    }
  }, [isSuperAdmin, user?.department?.id]);

  const loadRoster = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [entries, depts] = await Promise.all([
        fetchRoster(),
        fetchDepartments().catch(() => []),
      ]);
      setRosterEntries(entries);
      setDepartments(depts);
      if (depts.length > 0) {
        setRosterForm((prev) => ({
          ...prev,
          departmentId: prev.departmentId || user?.department?.id || depts[0]._id,
        }));
      }
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to load student roster.');
    } finally {
      setLoading(false);
    }
  }, [user?.department?.id]);

  const loadSettings = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await fetchAdminSettings();
      setSettings(data);
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to load settings.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (activeTab === 'users') {
      loadUsers();
    } else if (activeTab === 'roster') {
      loadRoster();
    } else if (activeTab === 'departments' && isSuperAdmin) {
      loadDepartments();
    } else if (activeTab === 'settings') {
      loadSettings();
    }
  }, [activeTab, isSuperAdmin, loadUsers, loadRoster, loadDepartments, loadSettings]);

  const filteredUsers = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    if (!q) return users;
    return users.filter(
      (u) =>
        u.name.toLowerCase().includes(q) ||
        (u.email || '').toLowerCase().includes(q) ||
        (u.registerNumberMasked || '').toLowerCase().includes(q) ||
        (u.department?.code || '').toLowerCase().includes(q)
    );
  }, [users, userSearch]);

  const filteredRoster = useMemo(() => {
    const q = rosterSearch.trim().toLowerCase();
    if (!q) return rosterEntries;
    return rosterEntries.filter(
      (r) =>
        r.name.toLowerCase().includes(q) ||
        (r.registerNumberMasked || '').toLowerCase().includes(q) ||
        (r.registerNumber || '').includes(q) ||
        (r.department?.code || '').toLowerCase().includes(q) ||
        String(r.batch).includes(q)
    );
  }, [rosterEntries, rosterSearch]);

  const handleUserAction = async (targetId, payload) => {
    setError('');
    try {
      await updateAdminUserStatus(targetId, payload);
      toast.success('Account updated successfully.');
      await loadUsers();
    } catch (err) {
      const msg = err.response?.data?.error || 'Action failed.';
      setError(msg);
      toast.error(msg);
    }
  };

  const handleAddRoster = async (e) => {
    e.preventDefault();
    setError('');
    if (!/^\d{16}$/.test(rosterForm.registerNumber)) {
      setError('Register number must be exactly 16 numeric digits.');
      return;
    }
    setSavingRoster(true);
    try {
      await createRosterEntry({
        registerNumber: rosterForm.registerNumber,
        name: rosterForm.name,
        departmentId: isSuperAdmin ? rosterForm.departmentId : undefined,
        batch: Number(rosterForm.batch),
      });
      setRosterForm((prev) => ({ ...prev, registerNumber: '', name: '' }));
      toast.success('Student added to department roster.');
      await loadRoster();
    } catch (err) {
      const msg = err.response?.data?.details?.[0]?.message || err.response?.data?.error || 'Failed to add roster entry.';
      setError(msg);
      toast.error(msg);
    } finally {
      setSavingRoster(false);
    }
  };

  const handleImportCsv = async (e) => {
    e.preventDefault();
    setError('');
    setImportSummary(null);
    if (!csvFile && !csvText.trim()) {
      setError('Upload a .csv file or paste CSV rows first.');
      return;
    }
    setSavingRoster(true);
    try {
      const summary = await importRosterCsv({ file: csvFile, csvText });
      setImportSummary(summary);
      setCsvFile(null);
      setCsvText('');
      toast.success(`Imported ${summary.importedCount} roster entry(ies).`);
      await loadRoster();
    } catch (err) {
      const msg = err.response?.data?.error || 'CSV import failed.';
      setError(msg);
      toast.error(msg);
    } finally {
      setSavingRoster(false);
    }
  };

  const handleDeleteRoster = async (entryId) => {
    setError('');
    try {
      await deleteRosterEntry(entryId);
      toast.success('Roster entry removed.');
      await loadRoster();
    } catch (err) {
      toast.error(err.response?.data?.error || 'Failed to remove roster entry.');
    }
  };

  const handleCreateDept = async (e) => {
    e.preventDefault();
    setError('');
    setCreatingDept(true);
    try {
      await createDepartment(newDept);
      setNewDept({ code: '', name: '', accentColor: '#6366F1' });
      toast.success('Department created.');
      await loadDepartments();
    } catch (err) {
      const msg = err.response?.data?.error || 'Failed to create department.';
      setError(msg);
      toast.error(msg);
    } finally {
      setCreatingDept(false);
    }
  };

  const handleToggleDept = async (dept) => {
    setError('');
    try {
      await updateDepartment(dept._id, { isActive: !dept.isActive });
      toast.success(`Department ${dept.code} updated.`);
      await loadDepartments();
    } catch (err) {
      const msg = err.response?.data?.error || 'Failed to update department.';
      setError(msg);
      toast.error(msg);
    }
  };

  const handleToggleWatermark = async () => {
    setError('');
    setSavingSettings(true);
    try {
      const updated = await updateAdminSettings({ watermarkEnabled: !settings.watermarkEnabled });
      setSettings(updated);
      toast.success(`PDF watermarking ${updated.watermarkEnabled ? 'enabled' : 'disabled'}.`);
    } catch (err) {
      const msg = err.response?.data?.error || 'Failed to update settings.';
      setError(msg);
      toast.error(msg);
    } finally {
      setSavingSettings(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-primary sm:text-3xl">
            Admin &amp; Moderation Console
          </h1>
          <p className="mt-1 text-sm text-secondary">
            {isSuperAdmin
              ? 'Global user approvals, student roster, and department settings'
              : `Department administration scoped to ${user.department?.code}`}
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <Button
            variant={activeTab === 'users' ? 'primary' : 'secondary'}
            onClick={() => setActiveTab('users')}
          >
            <Users className="h-4 w-4" />
            Users &amp; Approvals
          </Button>
          <Button
            variant={activeTab === 'roster' ? 'primary' : 'secondary'}
            onClick={() => setActiveTab('roster')}
          >
            <GraduationCap className="h-4 w-4" />
            Student Roster
          </Button>
          <Button
            variant={activeTab === 'lifecycle' ? 'primary' : 'secondary'}
            onClick={() => setActiveTab('lifecycle')}
          >
            <Users className="h-4 w-4" />
            Student Lifecycle
          </Button>
          {isSuperAdmin && (
            <Button
              variant={activeTab === 'departments' ? 'primary' : 'secondary'}
              onClick={() => setActiveTab('departments')}
            >
              <Building2 className="h-4 w-4" />
              Departments
            </Button>
          )}
          <Button
            variant={activeTab === 'settings' ? 'primary' : 'secondary'}
            onClick={() => setActiveTab('settings')}
          >
            <Settings className="h-4 w-4" />
            Settings
          </Button>
        </div>
      </div>

      <AlertBanner type="error" message={error} />

      {activeTab === 'users' && (
        <div className="space-y-4">
          <Card>
            <CardContent className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex flex-wrap gap-2">
                {['pending', 'active', 'suspended', 'all'].map((status) => (
                  <button
                    key={status}
                    type="button"
                    onClick={() => setStatusFilter(status)}
                    className={`rounded-full px-3.5 py-1.5 text-xs font-semibold capitalize transition duration-150 ${
                      statusFilter === status
                        ? 'brand-gradient text-white shadow-glow'
                        : 'border border-subtle bg-page/60 text-secondary hover:bg-raised hover:text-primary'
                    }`}
                  >
                    {status}
                  </button>
                ))}
              </div>

              <div className="w-full sm:w-64">
                <Input
                  id="admin-user-search"
                  aria-label="Filter users by name, identifier, or department"
                  type="search"
                  value={userSearch}
                  onChange={(e) => setUserSearch(e.target.value)}
                  placeholder="Search user or dept..."
                  leftSlot={<Search className="h-4 w-4" />}
                  className="py-2 text-xs"
                />
              </div>
            </CardContent>
          </Card>

          {loading ? (
            <TableSkeleton rows={5} />
          ) : filteredUsers.length === 0 ? (
            <EmptyState
              icon={Users}
              title={`No ${statusFilter === 'all' ? '' : statusFilter + ' '}users found`}
              description="Accounts matching this filter will appear here for review."
            />
          ) : (
            <Card className="overflow-hidden">
              <div className="max-h-[560px] overflow-auto">
                <table className="min-w-full divide-y divide-subtle text-sm">
                  <thead className="sticky top-0 z-10 border-b border-subtle bg-surface/95 text-left text-xs font-semibold uppercase tracking-wider text-secondary backdrop-blur">
                    <tr>
                      <th className="px-5 py-3.5">User</th>
                      <th className="px-5 py-3.5">Department</th>
                      <th className="px-5 py-3.5">Role</th>
                      <th className="px-5 py-3.5">Status</th>
                      <th className="px-5 py-3.5 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-subtle">
                    {filteredUsers.map((u) => {
                      const isSelf = u._id === user.id;
                      const revealed = Boolean(revealedIds[u._id]);
                      const identifier = u.registerNumberMasked
                        ? revealed && u.registerNumber
                          ? u.registerNumber
                          : u.registerNumberMasked
                        : u.email;
                      return (
                        <tr
                          key={u._id}
                          className="odd:bg-surface even:bg-raised/35 transition hover:bg-raised/70"
                        >
                          <td className="px-5 py-3.5">
                            <div className="flex items-center gap-3">
                              <Avatar name={u.name} size="sm" />
                              <div>
                                <div className="font-semibold text-primary">
                                  {u.name}
                                  {u.batch ? (
                                    <span className="ml-2 text-xs font-normal text-secondary">
                                      (Batch {u.batch})
                                    </span>
                                  ) : null}
                                </div>
                                <div className="flex items-center gap-1.5 font-mono text-xs text-secondary">
                                  <span>{identifier}</span>
                                  {u.registerNumber && (
                                    <button
                                      type="button"
                                      onClick={() => toggleReveal(u._id)}
                                      aria-label={revealed ? 'Mask register number' : 'Reveal register number'}
                                      className="rounded p-0.5 text-secondary hover:text-primary"
                                    >
                                      {revealed ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                                    </button>
                                  )}
                                </div>
                              </div>
                            </div>
                          </td>
                          <td className="px-5 py-3.5">
                            <Badge
                              className="border-0 text-white"
                              style={{ backgroundColor: u.department?.accentColor || '#6366F1' }}
                            >
                              {u.department?.code || '—'}
                            </Badge>
                          </td>
                          <td className="px-5 py-3.5">
                            {isSuperAdmin && !isSelf && u.role !== 'super_admin' ? (
                              <select
                                aria-label={`Role for ${u.name}`}
                                value={u.role}
                                onChange={(e) => handleUserAction(u._id, { role: e.target.value })}
                                className="dept-field rounded-lg border border-fieldborder bg-field px-2.5 py-1 text-xs font-medium text-fieldtext focus:border-[#22D3EE] focus:outline-none focus:ring-2 focus:ring-[#22D3EE]/30"
                              >
                                <option value="student">student</option>
                                <option value="faculty">faculty</option>
                                <option value="hod">hod</option>
                              </select>
                            ) : (
                              <span className="capitalize text-secondary">
                                {u.role.replace('_', ' ')}
                              </span>
                            )}
                          </td>
                          <td className="px-5 py-3.5">
                            <Badge variant={STATUS_BADGE[u.status] || 'neutral'} className="capitalize">
                              {u.status}
                            </Badge>
                          </td>
                          <td className="px-5 py-3.5 text-right">
                            {!isSelf && u.role !== 'super_admin' && (
                              <div className="inline-flex gap-2">
                                {u.status !== 'active' && (
                                  <button
                                    type="button"
                                    onClick={() => handleUserAction(u._id, { status: 'active' })}
                                    className="inline-flex items-center gap-1 rounded-xl bg-[#22C55E] px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-emerald-500 active:scale-[0.98]"
                                  >
                                    <Check className="h-3.5 w-3.5" />
                                    Approve
                                  </button>
                                )}
                                {u.status !== 'suspended' && (
                                  <button
                                    type="button"
                                    onClick={() => handleUserAction(u._id, { status: 'suspended' })}
                                    className="inline-flex items-center gap-1 rounded-xl border border-[#EF4444]/40 bg-[#EF4444]/15 px-3 py-1.5 text-xs font-semibold text-[#DC2626] transition hover:bg-[#EF4444]/25 dark:text-[#FCA5A5] active:scale-[0.98]"
                                  >
                                    <ShieldAlert className="h-3.5 w-3.5" />
                                    Suspend
                                  </button>
                                )}
                              </div>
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
        </div>
      )}

      {activeTab === 'roster' && (
        <div className="space-y-6">
          <div className="grid gap-6 lg:grid-cols-2">
            {/* Manual Add */}
            <Card>
              <CardHeader
                accent
                title="Add Student to Roster"
                subtitle="Pre-enrolled register numbers auto-activate on student sign-up"
              />
              <CardContent>
                <form onSubmit={handleAddRoster} className="space-y-4">
                  <Input
                    id="roster-reg"
                    label="16-Digit Register Number"
                    required
                    inputMode="numeric"
                    maxLength={16}
                    value={rosterForm.registerNumber}
                    onChange={(e) =>
                      setRosterForm({
                        ...rosterForm,
                        registerNumber: e.target.value.replace(/\D/g, '').slice(0, 16),
                      })
                    }
                    placeholder="2403123456782053"
                    helperText={`${rosterForm.registerNumber.length}/16 digits`}
                  />

                  <Input
                    id="roster-name"
                    label="Student Full Name"
                    required
                    minLength={2}
                    value={rosterForm.name}
                    onChange={(e) => setRosterForm({ ...rosterForm, name: e.target.value })}
                    placeholder="Priya Nair"
                  />

                  <div className="grid gap-4 sm:grid-cols-2">
                    {isSuperAdmin ? (
                      <Select
                        id="roster-dept"
                        label="Department"
                        value={rosterForm.departmentId}
                        onChange={(e) => setRosterForm({ ...rosterForm, departmentId: e.target.value })}
                      >
                        {departments.map((d) => (
                          <option key={d._id} value={d._id}>
                            {d.code} — {d.name}
                          </option>
                        ))}
                      </Select>
                    ) : (
                      <Input
                        id="roster-dept-locked"
                        label="Department"
                        disabled
                        value={`${user.department?.code} — ${user.department?.name}`}
                      />
                    )}

                    <Input
                      id="roster-batch"
                      label="Batch (Admission Year)"
                      type="number"
                      required
                      min={1990}
                      max={2100}
                      value={rosterForm.batch}
                      onChange={(e) => setRosterForm({ ...rosterForm, batch: e.target.value })}
                    />
                  </div>

                  <Button type="submit" loading={savingRoster} className="w-full">
                    <Plus className="h-4 w-4" />
                    Add Roster Entry
                  </Button>
                </form>
              </CardContent>
            </Card>

            {/* CSV Import */}
            <Card>
              <CardHeader
                accent
                title="Import Student Roster CSV"
                subtitle="Columns: registerNumber,name,department,batch"
                action={<FileSpreadsheet className="h-5 w-5 text-[#22D3EE]" />}
              />
              <CardContent>
                <form onSubmit={handleImportCsv} className="space-y-4">
                  <div className="rounded-xl border border-subtle bg-page/60 p-3 text-xs text-secondary">
                    <p className="font-semibold text-primary">CSV Format Example:</p>
                    <pre className="mt-1 overflow-x-auto font-mono text-[11px]">
{`registerNumber,name,department,batch
2403123456782053,Priya Nair,${user.department?.code || 'CSE'},2024`}
                    </pre>
                  </div>

                  <div>
                    <label
                      htmlFor="roster-csv-file"
                      className="mb-1.5 block text-sm font-medium text-primary"
                    >
                      Upload .csv File (optional)
                    </label>
                    <input
                      id="roster-csv-file"
                      type="file"
                      accept=".csv,text/csv"
                      onChange={(e) => setCsvFile(e.target.files?.[0] || null)}
                      className="block w-full rounded-xl border border-subtle bg-page/70 px-3 py-2 text-xs text-primary file:mr-3 file:rounded-lg file:border-0 file:bg-raised file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-primary"
                    />
                  </div>

                  <Textarea
                    id="roster-csv-text"
                    label="Or Paste CSV Rows"
                    rows={3}
                    value={csvText}
                    onChange={(e) => setCsvText(e.target.value)}
                    placeholder={`2403123456782053,Priya Nair,${user.department?.code || 'CSE'},2024`}
                  />

                  <Button type="submit" loading={savingRoster} className="w-full">
                    <UploadCloud className="h-4 w-4" />
                    Import CSV
                  </Button>

                  {importSummary && (
                    <div className="rounded-xl border border-[#22C55E]/35 bg-[#22C55E]/10 p-3 text-xs text-primary">
                      <p className="font-semibold">
                        Imported: {importSummary.importedCount} · Duplicates skipped: {importSummary.duplicateCount} · Errors: {importSummary.errorCount}
                      </p>
                      {importSummary.errors?.length > 0 && (
                        <ul className="mt-1.5 list-disc pl-4 text-[#EF4444]">
                          {importSummary.errors.slice(0, 5).map((errItem, idx) => (
                            <li key={idx}>
                              Row {errItem.row}: {errItem.reason}
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  )}
                </form>
              </CardContent>
            </Card>
          </div>

          {/* Roster Table */}
          <Card>
            <CardHeader
              title={`Roster Entries (${filteredRoster.length})`}
              subtitle="Register numbers are masked by default; authorized admins can reveal per row"
              action={
                <div className="w-full sm:w-64">
                  <Input
                    id="roster-search"
                    aria-label="Search roster"
                    type="search"
                    value={rosterSearch}
                    onChange={(e) => setRosterSearch(e.target.value)}
                    placeholder="Search name, batch, dept..."
                    leftSlot={<Search className="h-4 w-4" />}
                    className="py-1.5 text-xs"
                  />
                </div>
              }
            />
            {loading ? (
              <div className="p-4">
                <TableSkeleton rows={4} />
              </div>
            ) : filteredRoster.length === 0 ? (
              <div className="p-6">
                <EmptyState
                  icon={GraduationCap}
                  title="No roster entries yet"
                  description="Add students manually or import a CSV so they auto-activate when registering."
                />
              </div>
            ) : (
              <div className="max-h-[460px] overflow-auto">
                <table className="min-w-full divide-y divide-subtle text-sm">
                  <thead className="sticky top-0 z-10 border-b border-subtle bg-surface/95 text-left text-xs font-semibold uppercase tracking-wider text-secondary backdrop-blur">
                    <tr>
                      <th className="px-5 py-3">Student</th>
                      <th className="px-5 py-3">Register No.</th>
                      <th className="px-5 py-3">Department</th>
                      <th className="px-5 py-3">Batch</th>
                      <th className="px-5 py-3">Account</th>
                      <th className="px-5 py-3 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-subtle">
                    {filteredRoster.map((entry) => {
                      const revealed = Boolean(revealedIds[`roster-${entry.id}`]);
                      return (
                        <tr
                          key={entry.id}
                          className="odd:bg-surface even:bg-raised/35 transition hover:bg-raised/70"
                        >
                          <td className="px-5 py-3 font-semibold text-primary">{entry.name}</td>
                          <td className="px-5 py-3 font-mono text-xs text-secondary">
                            <div className="inline-flex items-center gap-1.5">
                              <span>
                                {revealed && entry.registerNumber
                                  ? entry.registerNumber
                                  : entry.registerNumberMasked}
                              </span>
                              {entry.registerNumber && (
                                <button
                                  type="button"
                                  onClick={() => toggleReveal(`roster-${entry.id}`)}
                                  aria-label={revealed ? 'Mask register number' : 'Reveal register number'}
                                  className="rounded p-0.5 hover:text-primary"
                                >
                                  {revealed ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                                </button>
                              )}
                            </div>
                          </td>
                          <td className="px-5 py-3">
                            <Badge
                              className="border-0 text-white"
                              style={{ backgroundColor: entry.department?.accentColor || '#6366F1' }}
                            >
                              {entry.department?.code}
                            </Badge>
                          </td>
                          <td className="px-5 py-3 text-secondary">{entry.batch}</td>
                          <td className="px-5 py-3">
                            <Badge variant={entry.claimed ? 'success' : 'neutral'}>
                              {entry.claimed ? 'Registered' : 'Not registered'}
                            </Badge>
                          </td>
                          <td className="px-5 py-3 text-right">
                            <button
                              type="button"
                              onClick={() => handleDeleteRoster(entry.id)}
                              aria-label={`Remove ${entry.name} from roster`}
                              className="rounded-lg p-1.5 text-secondary hover:bg-raised hover:text-[#EF4444]"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </div>
      )}

      {activeTab === 'lifecycle' && <StudentLifecycleSection />}

      {activeTab === 'departments' && isSuperAdmin && (
        <div className="grid gap-6 lg:grid-cols-3">
          <Card className="h-fit">
            <CardHeader accent title="Add Department" subtitle="Define code, name, and accent color" />
            <CardContent>
              <form onSubmit={handleCreateDept} className="space-y-4">
                <Input
                  id="dept-code"
                  label="Code"
                  required
                  value={newDept.code}
                  onChange={(e) => setNewDept({ ...newDept, code: e.target.value.toUpperCase() })}
                  placeholder="AIDS"
                />

                <Input
                  id="dept-name"
                  label="Full Name"
                  required
                  value={newDept.name}
                  onChange={(e) => setNewDept({ ...newDept, name: e.target.value })}
                  placeholder="Artificial Intelligence & Data Science"
                />

                <div>
                  <label htmlFor="dept-color" className="mb-1.5 block text-sm font-medium text-primary">
                    Accent Color
                  </label>
                  <div className="flex items-center gap-3">
                    <input
                      id="dept-color"
                      type="color"
                      value={newDept.accentColor}
                      onChange={(e) => setNewDept({ ...newDept, accentColor: e.target.value })}
                      className="h-10 w-14 cursor-pointer rounded-xl border border-subtle bg-transparent"
                    />
                    <span className="font-mono text-xs text-secondary">{newDept.accentColor}</span>
                  </div>
                </div>

                <Button type="submit" loading={creatingDept} className="w-full">
                  Create Department
                </Button>
              </form>
            </CardContent>
          </Card>

          <div className="space-y-3 lg:col-span-2">
            {loading ? (
              <TableSkeleton rows={4} />
            ) : (
              departments.map((d) => (
                <Card key={d._id}>
                  <CardContent className="flex items-center justify-between gap-4 p-4">
                    <div className="flex items-center gap-3.5">
                      <span
                        className="h-10 w-10 shrink-0 rounded-xl border border-white/15 shadow-sm"
                        style={{ backgroundColor: d.accentColor }}
                      />
                      <div>
                        <p className="font-semibold text-primary">
                          {d.code} — {d.name}
                        </p>
                        <div className="mt-1 flex items-center gap-2 text-xs text-secondary">
                          <Badge variant={d.isActive ? 'success' : 'neutral'}>
                            {d.isActive ? 'Active' : 'Inactive'}
                          </Badge>
                          <span className="font-mono">{d.accentColor}</span>
                        </div>
                      </div>
                    </div>

                    <Button variant="secondary" size="sm" onClick={() => handleToggleDept(d)}>
                      {d.isActive ? 'Deactivate' : 'Activate'}
                    </Button>
                  </CardContent>
                </Card>
              ))
            )}
          </div>
        </div>
      )}

      {activeTab === 'settings' && (
        <Card>
          <CardHeader
            accent
            title="Document Security Settings"
            subtitle="Configure PDF download watermarking (overrides .env default)"
          />
          <CardContent className="space-y-4">
            {loading ? (
              <TableSkeleton rows={2} />
            ) : (
              <div className="flex flex-col gap-4 rounded-2xl border border-subtle bg-page/50 p-5 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <div className="flex items-center gap-2.5">
                    <h3 className="font-display text-base font-semibold text-primary">
                      PDF Download Watermarking
                    </h3>
                    <Badge variant={settings.watermarkEnabled ? 'success' : 'neutral'}>
                      {settings.watermarkEnabled ? 'Enabled' : 'Disabled'}
                    </Badge>
                  </div>
                  <p className="mt-1 text-xs text-secondary">
                    When enabled, downloaded PDF files are stamped with the downloader&apos;s name, department code, and date.
                    (.env default: <span className="font-mono">{String(settings.envDefaultWatermarkEnabled)}</span>)
                  </p>
                </div>

                {isSuperAdmin ? (
                  <Button
                    variant={settings.watermarkEnabled ? 'secondary' : 'primary'}
                    loading={savingSettings}
                    onClick={handleToggleWatermark}
                  >
                    {settings.watermarkEnabled ? 'Disable Watermark' : 'Enable Watermark'}
                  </Button>
                ) : (
                  <Badge variant="neutral">Managed by Super Admin</Badge>
                )}
              </div>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
