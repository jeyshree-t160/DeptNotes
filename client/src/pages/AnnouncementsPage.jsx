import { useCallback, useEffect, useState } from 'react';
import {
  Archive,
  CheckCheck,
  Download,
  Edit3,
  Globe2,
  Megaphone,
  Paperclip,
  Pin,
  Plus,
  Send,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { useAnnouncementNotifications } from '../context/AnnouncementContext';
import { fetchDepartments } from '../api/departmentsApi';
import {
  createAnnouncement,
  deleteAnnouncement,
  downloadAnnouncementAttachment,
  fetchAnnouncements,
  updateAnnouncement,
} from '../api/announcementsApi';
import FileTypeTile from '../components/notes/FileTypeTile';
import AlertBanner from '../components/ui/AlertBanner';
import Avatar from '../components/ui/Avatar';
import Badge from '../components/ui/Badge';
import Button from '../components/ui/Button';
import Card, { CardContent } from '../components/ui/Card';
import EmptyState from '../components/ui/EmptyState';
import { Input, Select, Textarea } from '../components/ui/Input';
import Modal from '../components/ui/Modal';
import { CardGridSkeleton } from '../components/ui/Skeleton';

const ALLOWED_EXTS = ['.pdf', '.ppt', '.pptx', '.doc', '.docx'];
const MAX_SIZE_BYTES = 20 * 1024 * 1024;

const STATUS_BADGE = {
  published: 'success',
  scheduled: 'info',
  draft: 'warning',
  expired: 'neutral',
  archived: 'neutral',
};

const EMPTY_FORM = {
  title: '',
  message: '',
  audienceScope: 'all',
  targetDepartments: [],
  targetRoles: [],
  targetBatch: '',
  priority: 'normal',
  pinned: false,
  status: 'published',
  publishAt: '',
  expiresAt: '',
};

export default function AnnouncementsPage() {
  const { user } = useAuth();
  const toast = useToast();
  const { refreshUnread, markRead, markAllRead } = useAnnouncementNotifications();

  const canPublish = user?.role !== 'student';
  const isSuperAdmin = user?.role === 'super_admin';

  const [tab, setTab] = useState('feed'); // 'feed' | 'manage'
  const [manageStatus, setManageStatus] = useState('all');
  const [announcements, setAnnouncements] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [attachment, setAttachment] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params =
        tab === 'manage' && canPublish
          ? { scope: 'manage', ...(manageStatus !== 'all' ? { status: manageStatus } : {}) }
          : { scope: 'feed' };
      const [list, depts] = await Promise.all([
        fetchAnnouncements(params),
        fetchDepartments().catch(() => []),
      ]);
      setAnnouncements(list);
      setDepartments(depts);
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to load announcements.');
    } finally {
      setLoading(false);
    }
  }, [tab, manageStatus, canPublish]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const openCreateModal = () => {
    setEditingItem(null);
    setForm(EMPTY_FORM);
    setAttachment(null);
    setModalOpen(true);
  };

  const openEditModal = (item) => {
    setEditingItem(item);
    setForm({
      title: item.title,
      message: item.message,
      audienceScope: item.audienceScope || 'all',
      targetDepartments: (item.targetDepartments || []).map((d) => d._id || d),
      targetRoles: item.targetRoles || [],
      targetBatch: item.targetBatch ? String(item.targetBatch) : '',
      priority: item.priority || 'normal',
      pinned: Boolean(item.pinned),
      status: item.status === 'expired' ? 'draft' : item.status,
      publishAt: item.publishAt ? new Date(item.publishAt).toISOString().slice(0, 16) : '',
      expiresAt: item.expiresAt ? new Date(item.expiresAt).toISOString().slice(0, 16) : '',
    });
    setAttachment(null);
    setModalOpen(true);
  };

  const handleAttachmentChange = (e) => {
    const chosen = e.target.files?.[0] || null;
    if (!chosen) {
      setAttachment(null);
      return;
    }
    const lower = chosen.name.toLowerCase();
    if (!ALLOWED_EXTS.some((ext) => lower.endsWith(ext))) {
      e.target.value = '';
      toast.error('Only .pdf, .ppt, .pptx, .doc, .docx attachments are allowed (no images).');
      return;
    }
    if (chosen.size > MAX_SIZE_BYTES) {
      e.target.value = '';
      toast.error('Attachment exceeds the 20 MB maximum size limit.');
      return;
    }
    setAttachment(chosen);
  };

  const toggleArrValue = (key, val) => {
    setForm((prev) => {
      const exists = prev[key].includes(val);
      return {
        ...prev,
        [key]: exists ? prev[key].filter((v) => v !== val) : [...prev[key], val],
      };
    });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      if (editingItem) {
        await updateAnnouncement(editingItem.id, {
          title: form.title,
          message: form.message,
          audienceScope: form.audienceScope,
          ...(isSuperAdmin ? { targetDepartments: form.targetDepartments } : {}),
          targetRoles: form.targetRoles,
          targetBatch: form.targetBatch ? Number(form.targetBatch) : null,
          priority: form.priority,
          pinned: form.pinned,
          status: form.status,
          publishAt: form.status === 'scheduled' && form.publishAt ? new Date(form.publishAt).toISOString() : null,
          expiresAt: form.expiresAt ? new Date(form.expiresAt).toISOString() : null,
        });
        toast.success('Announcement updated.');
      } else {
        const fd = new FormData();
        fd.append('title', form.title);
        fd.append('message', form.message);
        fd.append('audienceScope', form.audienceScope);
        if (isSuperAdmin && form.targetDepartments.length > 0) {
          fd.append('targetDepartments', JSON.stringify(form.targetDepartments));
        }
        if (form.targetRoles.length > 0) {
          fd.append('targetRoles', JSON.stringify(form.targetRoles));
        }
        if (form.targetBatch) {
          fd.append('targetBatch', form.targetBatch);
        }
        fd.append('priority', form.priority);
        fd.append('pinned', String(form.pinned));
        fd.append('status', form.status);
        if (form.status === 'scheduled' && form.publishAt) {
          fd.append('publishAt', new Date(form.publishAt).toISOString());
        }
        if (form.expiresAt) {
          fd.append('expiresAt', new Date(form.expiresAt).toISOString());
        }
        if (attachment) {
          fd.append('file', attachment);
        }
        await createAnnouncement(fd);
        toast.success('Announcement saved.');
      }
      setModalOpen(false);
      await Promise.all([loadData(), refreshUnread()]);
    } catch (err) {
      const apiErr = err.response?.data;
      toast.error(apiErr?.details?.[0]?.message || apiErr?.error || 'Failed to save announcement.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleQuickStatus = async (item, nextStatus) => {
    try {
      await updateAnnouncement(item.id, { status: nextStatus });
      toast.success(`Announcement marked ${nextStatus}.`);
      await Promise.all([loadData(), refreshUnread()]);
    } catch (err) {
      toast.error(err.response?.data?.error || 'Failed to update status.');
    }
  };

  const handleDelete = async (id) => {
    try {
      await deleteAnnouncement(id);
      toast.success('Announcement deleted.');
      await Promise.all([loadData(), refreshUnread()]);
    } catch (err) {
      toast.error(err.response?.data?.error || 'Failed to delete announcement.');
    }
  };

  const handleMarkItemRead = async (item) => {
    if (item.isRead) return;
    try {
      await markRead(item.id);
      setAnnouncements((prev) =>
        prev.map((a) => (a.id === item.id ? { ...a, isRead: true } : a))
      );
    } catch {
      // Ignore silent read error
    }
  };

  const handleMarkAllRead = async () => {
    try {
      await markAllRead();
      setAnnouncements((prev) => prev.map((a) => ({ ...a, isRead: true })));
      toast.success('All announcements marked as read.');
    } catch {
      toast.error('Unable to mark all as read.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-primary sm:text-3xl">
            Announcements
          </h1>
          <p className="mt-1 text-sm text-secondary">
            Official department notices and campus-wide updates.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {tab === 'feed' && announcements.some((a) => !a.isRead) && (
            <Button variant="secondary" size="sm" onClick={handleMarkAllRead}>
              <CheckCheck className="h-4 w-4 text-[#22D3EE]" />
              Mark all read
            </Button>
          )}
          {canPublish && (
            <>
              <Button
                variant={tab === 'feed' ? 'primary' : 'secondary'}
                size="sm"
                onClick={() => setTab('feed')}
              >
                Feed
              </Button>
              <Button
                variant={tab === 'manage' ? 'primary' : 'secondary'}
                size="sm"
                onClick={() => setTab('manage')}
              >
                Manage
              </Button>
              <Button size="sm" onClick={openCreateModal}>
                <Plus className="h-4 w-4" />
                New Announcement
              </Button>
            </>
          )}
        </div>
      </div>

      {tab === 'manage' && canPublish && (
        <div className="flex flex-wrap gap-2">
          {['all', 'published', 'scheduled', 'draft', 'expired', 'archived'].map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setManageStatus(st)}
              className={`rounded-full px-3.5 py-1.5 text-xs font-semibold capitalize transition ${
                manageStatus === st
                  ? 'brand-gradient text-white shadow-glow'
                  : 'border border-subtle bg-surface text-secondary hover:bg-raised hover:text-primary'
              }`}
            >
              {st}
            </button>
          ))}
        </div>
      )}

      <AlertBanner type="error" message={error} />

      {loading ? (
        <CardGridSkeleton count={3} />
      ) : announcements.length === 0 ? (
        <EmptyState
          icon={Megaphone}
          title="No announcements here yet"
          description={
            tab === 'manage'
              ? 'Create a draft, scheduled notice, or published announcement.'
              : 'Department and campus notices will appear here when published.'
          }
          action={
            canPublish && (
              <Button onClick={openCreateModal}>
                <Plus className="h-4 w-4" />
                Publish Announcement
              </Button>
            )
          }
        />
      ) : (
        <div className="space-y-4">
          {announcements.map((item) => {
            const unread = tab === 'feed' && !item.isRead;
            const canManageItem =
              isSuperAdmin ||
              (user?.role === 'hod' && !item.isGlobal && item.department?.code === user.department?.code) ||
              item.isAuthor;

            return (
              <Card
                key={item.id}
                className={`transition duration-150 ${
                  unread
                    ? 'border-l-4 border-l-[#22D3EE] bg-raised/45'
                    : item.priority === 'important'
                      ? 'border-l-4 border-l-[#F59E0B]'
                      : ''
                }`}
              >
                <CardContent
                  className="space-y-4"
                  onClick={() => tab === 'feed' && handleMarkItemRead(item)}
                >
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                    <div className="space-y-2">
                      <div className="flex flex-wrap items-center gap-2">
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
                        {unread && <Badge variant="info">Unread</Badge>}
                        {item.isGlobal ? (
                          <Badge variant="purple">
                            <Globe2 className="h-3 w-3" />
                            {item.targetDepartments?.length > 0
                              ? item.targetDepartments.map((d) => d.code).join(', ')
                              : 'All Departments'}
                          </Badge>
                        ) : (
                          <Badge
                            className="border-0 text-white"
                            style={{ backgroundColor: item.department?.accentColor || '#6366F1' }}
                          >
                            {item.department?.code}
                          </Badge>
                        )}
                        {item.targetBatch && <Badge variant="neutral">Batch {item.targetBatch}</Badge>}
                        {tab === 'manage' && (
                          <Badge variant={STATUS_BADGE[item.status] || 'neutral'} className="capitalize">
                            {item.status}
                          </Badge>
                        )}
                      </div>

                      <h2 className="font-display text-lg font-bold text-primary">{item.title}</h2>
                    </div>

                    <div className="flex shrink-0 items-center gap-2">
                      {unread && (
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleMarkItemRead(item);
                          }}
                        >
                          Mark read
                        </Button>
                      )}
                      {tab === 'manage' && canManageItem && (
                        <>
                          <Button variant="secondary" size="sm" onClick={() => openEditModal(item)}>
                            <Edit3 className="h-3.5 w-3.5" />
                            Edit
                          </Button>
                          {item.status === 'published' ? (
                            <Button
                              variant="secondary"
                              size="sm"
                              onClick={() => handleQuickStatus(item, 'draft')}
                            >
                              Unpublish
                            </Button>
                          ) : item.status !== 'archived' ? (
                            <Button
                              size="sm"
                              onClick={() => handleQuickStatus(item, 'published')}
                            >
                              <Send className="h-3.5 w-3.5" />
                              Publish
                            </Button>
                          ) : null}
                          {item.status !== 'archived' && (
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => handleQuickStatus(item, 'archived')}
                              aria-label="Archive announcement"
                            >
                              <Archive className="h-4 w-4" />
                            </Button>
                          )}
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => handleDelete(item.id)}
                            aria-label="Delete announcement"
                            className="text-[#EF4444] hover:text-[#EF4444]"
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </>
                      )}
                    </div>
                  </div>

                  <p className="whitespace-pre-line text-sm leading-relaxed text-secondary">
                    {item.message}
                  </p>

                  {item.attachment && (
                    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-subtle bg-page/60 p-3">
                      <div className="flex items-center gap-3">
                        <FileTypeTile extension={item.attachment.extension} showLabel={false} />
                        <div>
                          <p className="flex items-center gap-1.5 text-xs font-semibold text-primary">
                            <Paperclip className="h-3.5 w-3.5 text-[#22D3EE]" />
                            {item.attachment.originalName}
                          </p>
                          <p className="text-[11px] text-secondary">
                            {(item.attachment.sizeBytes / 1024).toFixed(1)} KB
                          </p>
                        </div>
                      </div>
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={(e) => {
                          e.stopPropagation();
                          downloadAnnouncementAttachment(item.id, item.attachment.originalName);
                        }}
                      >
                        <Download className="h-3.5 w-3.5" />
                        Download
                      </Button>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-subtle pt-3 text-xs text-secondary">
                    <div className="flex items-center gap-2">
                      <Avatar name={item.author?.name || 'Staff'} size="sm" />
                      <span>
                        Posted by <strong className="text-primary">{item.author?.name}</strong>
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-3">
                      <span>
                        {new Date(item.publishedAt || item.createdAt).toLocaleString()}
                      </span>
                      {item.expiresAt && (
                        <span>Expires {new Date(item.expiresAt).toLocaleDateString()}</span>
                      )}
                    </div>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      {/* Create / Edit Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingItem ? 'Edit Announcement' : 'Publish Announcement'}
        subtitle={
          isSuperAdmin
            ? 'Publish globally across departments or to specific roles/batches.'
            : `Scoped to ${user.department?.code} department.`
        }
        maxWidth="max-w-2xl"
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <Input
            id="ann-title"
            label="Title"
            required
            minLength={3}
            maxLength={150}
            value={form.title}
            onChange={(e) => setForm({ ...form, title: e.target.value })}
            placeholder="Mid-semester exam timetable & syllabus update"
          />

          <Textarea
            id="ann-message"
            label="Plain-Text Message"
            required
            rows={4}
            maxLength={3000}
            value={form.message}
            onChange={(e) => setForm({ ...form, message: e.target.value })}
            placeholder="Write your announcement clearly..."
          />

          <div className="grid gap-4 sm:grid-cols-3">
            <Select
              id="ann-audience"
              label="Audience"
              value={form.audienceScope}
              onChange={(e) => setForm({ ...form, audienceScope: e.target.value })}
            >
              <option value="all">
                {isSuperAdmin ? 'All Departments' : `All in ${user.department?.code}`}
              </option>
              {isSuperAdmin && (
                <option value="selected_departments">Selected Departments</option>
              )}
              <option value="roles">Specific Roles</option>
            </Select>

            <Select
              id="ann-priority"
              label="Priority"
              value={form.priority}
              onChange={(e) => setForm({ ...form, priority: e.target.value })}
            >
              <option value="normal">Normal</option>
              <option value="important">Important</option>
            </Select>

            <Input
              id="ann-batch"
              label="Batch Filter (optional)"
              type="number"
              min={1990}
              max={2100}
              value={form.targetBatch}
              onChange={(e) => setForm({ ...form, targetBatch: e.target.value })}
              placeholder="e.g. 2024"
            />
          </div>

          {isSuperAdmin && form.audienceScope === 'selected_departments' && (
            <fieldset className="rounded-xl border border-subtle bg-page/50 p-3">
              <legend className="px-1 text-xs font-semibold text-primary">
                Target Departments
              </legend>
              <div className="mt-1 grid grid-cols-2 gap-2 sm:grid-cols-4">
                {departments.map((d) => (
                  <label key={d._id} className="flex cursor-pointer items-center gap-2 text-xs text-primary">
                    <input
                      type="checkbox"
                      checked={form.targetDepartments.includes(d._id)}
                      onChange={() => toggleArrValue('targetDepartments', d._id)}
                      className="accent-[#6366F1]"
                    />
                    {d.code}
                  </label>
                ))}
              </div>
            </fieldset>
          )}

          {form.audienceScope === 'roles' && (
            <fieldset className="rounded-xl border border-subtle bg-page/50 p-3">
              <legend className="px-1 text-xs font-semibold text-primary">Target Roles</legend>
              <div className="mt-1 flex flex-wrap gap-4">
                {['student', 'faculty', 'hod'].map((r) => (
                  <label key={r} className="flex cursor-pointer items-center gap-2 text-xs capitalize text-primary">
                    <input
                      type="checkbox"
                      checked={form.targetRoles.includes(r)}
                      onChange={() => toggleArrValue('targetRoles', r)}
                      className="accent-[#6366F1]"
                    />
                    {r}
                  </label>
                ))}
              </div>
            </fieldset>
          )}

          <div className="grid gap-4 sm:grid-cols-3">
            <Select
              id="ann-status"
              label="Status"
              value={form.status}
              onChange={(e) => setForm({ ...form, status: e.target.value })}
            >
              <option value="published">Publish Now</option>
              <option value="draft">Save as Draft</option>
              <option value="scheduled">Schedule</option>
              {editingItem && <option value="archived">Archive</option>}
            </Select>

            {form.status === 'scheduled' && (
              <Input
                id="ann-publish-at"
                label="Publish Date & Time"
                type="datetime-local"
                required
                value={form.publishAt}
                onChange={(e) => setForm({ ...form, publishAt: e.target.value })}
              />
            )}

            <Input
              id="ann-expires-at"
              label="Expiry Date (optional)"
              type="datetime-local"
              value={form.expiresAt}
              onChange={(e) => setForm({ ...form, expiresAt: e.target.value })}
            />
          </div>

          <label className="flex cursor-pointer items-center gap-2 text-sm font-medium text-primary">
            <input
              type="checkbox"
              checked={form.pinned}
              onChange={(e) => setForm({ ...form, pinned: e.target.checked })}
              className="accent-[#6366F1]"
            />
            Pin this announcement to the top
          </label>

          {!editingItem && (
            <div>
              <label htmlFor="ann-file" className="mb-1.5 block text-sm font-medium text-primary">
                Optional Attachment (.pdf, .ppt, .pptx, .doc, .docx — max 20 MB)
              </label>
              <input
                id="ann-file"
                type="file"
                accept=".pdf,.ppt,.pptx,.doc,.docx"
                onChange={handleAttachmentChange}
                className="block w-full rounded-xl border border-subtle bg-page/70 px-3 py-2 text-xs text-primary file:mr-3 file:rounded-lg file:border-0 file:bg-raised file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-primary"
              />
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={submitting}>
              {editingItem ? 'Save Changes' : 'Submit Announcement'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
