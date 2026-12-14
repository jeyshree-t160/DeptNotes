import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  Download,
  FileText,
  Flag,
  Layers,
  MessageSquare,
  Send,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import {
  createNoteComment,
  deleteNoteComment,
  downloadNoteFile,
  fetchNoteById,
  fetchNoteComments,
  fetchNotePreviewBlob,
} from '../api/notesApi';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import FileTypeTile from '../components/notes/FileTypeTile';
import VisibilityBadge from '../components/notes/VisibilityBadge';
import AlertBanner from '../components/ui/AlertBanner';
import Avatar from '../components/ui/Avatar';
import Badge from '../components/ui/Badge';
import Button from '../components/ui/Button';
import Card, { CardContent, CardHeader } from '../components/ui/Card';
import { Select, Textarea } from '../components/ui/Input';
import Modal from '../components/ui/Modal';
import { Skeleton } from '../components/ui/Skeleton';

export default function NoteDetailPage() {
  const { id } = useParams();
  const { user } = useAuth();
  const toast = useToast();

  const [note, setNote] = useState(null);
  const [previewUrl, setPreviewUrl] = useState('');
  const [comments, setComments] = useState([]);
  const [commentText, setCommentText] = useState('');
  const [postingComment, setPostingComment] = useState(false);
  const [loading, setLoading] = useState(true);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [error, setError] = useState('');

  const [reportOpen, setReportOpen] = useState(false);
  const [reportReason, setReportReason] = useState('inappropriate');
  const [reportComment, setReportComment] = useState('');

  useEffect(() => {
    let active = true;
    let createdUrl = '';

    async function load() {
      setLoading(true);
      setError('');
      try {
        const data = await fetchNoteById(id);
        if (!active) return;
        setNote(data);

        fetchNoteComments(id)
          .then((list) => {
            if (active) setComments(list);
          })
          .catch(() => {});

        if (data.file.canPreviewInBrowser) {
          setPreviewLoading(true);
          try {
            const blob = await fetchNotePreviewBlob(id);
            if (!active) return;
            createdUrl = URL.createObjectURL(blob);
            setPreviewUrl(createdUrl);
          } catch {
            // Keep metadata visible even if preview fails
          } finally {
            if (active) setPreviewLoading(false);
          }
        }
      } catch (err) {
        if (active) {
          setError(err.response?.data?.error || 'Note not found or you do not have access.');
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    load();
    return () => {
      active = false;
      if (createdUrl) URL.revokeObjectURL(createdUrl);
    };
  }, [id]);

  const handleDownload = async () => {
    if (!note) return;
    setDownloading(true);
    try {
      await downloadNoteFile(note.id, note.file.originalName);
      setNote((prev) => (prev ? { ...prev, downloadCount: prev.downloadCount + 1 } : prev));
      toast.success(`Downloaded ${note.file.originalName}`);
    } catch (err) {
      const msg = err.response?.data?.error || 'Failed to download file.';
      setError(msg);
      toast.error(msg, 'Download failed');
    } finally {
      setDownloading(false);
    }
  };

  const handleReportSubmit = (e) => {
    e.preventDefault();
    setReportOpen(false);
    setReportComment('');
    toast.info(
      'Content reporting will be connected to the Admin moderation queue in Phase E.',
      'Report preview'
    );
  };

  const handleAddComment = async (e) => {
    e.preventDefault();
    const trimmed = commentText.trim();
    if (!trimmed) return;
    setPostingComment(true);
    try {
      const created = await createNoteComment(note.id, trimmed);
      setComments((prev) => [created, ...prev]);
      setCommentText('');
      toast.success('Comment posted.');
    } catch (err) {
      toast.error(err.response?.data?.error || 'Failed to post comment.');
    } finally {
      setPostingComment(false);
    }
  };

  const handleDeleteComment = async (commentId) => {
    try {
      await deleteNoteComment(note.id, commentId);
      setComments((prev) => prev.filter((c) => c.id !== commentId));
      toast.success('Comment removed.');
    } catch (err) {
      toast.error(err.response?.data?.error || 'Unable to delete comment.');
    }
  };

  if (loading) {
    return (
      <div className="grid gap-6 lg:grid-cols-12">
        <div className="lg:col-span-7">
          <Skeleton className="h-[640px] w-full rounded-2xl" />
        </div>
        <div className="lg:col-span-5">
          <Skeleton className="h-[420px] w-full rounded-2xl" />
        </div>
      </div>
    );
  }

  if (error || !note) {
    return (
      <div className="space-y-4">
        <Link
          to="/browse"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-secondary hover:text-primary"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to notes
        </Link>
        <AlertBanner type="error" message={error || 'Note not found'} />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-4">
        <Link
          to="/browse"
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-secondary transition hover:text-[#4F46E5] dark:hover:text-[#22D3EE]"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Browse Notes
        </Link>
      </div>

      {note.flaggedForReview && (
        <div className="flex items-start gap-3 rounded-2xl border border-[#F59E0B]/40 bg-[#F59E0B]/15 p-4 text-sm text-[#B45309] dark:text-[#FCD34D]">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-[#F59E0B]" />
          <div>
            <p className="font-semibold">Flagged for Administrator Review</p>
            <p className="mt-0.5 text-xs">
              {note.flagReason || 'Content appears mostly image-based.'}
            </p>
          </div>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Large Preview Panel */}
        <Card className="overflow-hidden lg:col-span-7">
          <CardHeader
            accent
            title="Secure Document Preview"
            subtitle="Streamed via authenticated permission check"
            action={<FileTypeTile extension={note.file.extension} />}
          />
          <CardContent className="p-4">
            {note.file.canPreviewInBrowser ? (
              previewLoading ? (
                <Skeleton className="h-[660px] w-full rounded-xl" />
              ) : previewUrl ? (
                <iframe
                  src={previewUrl}
                  title={`Preview of ${note.title}`}
                  className="h-[660px] w-full rounded-xl border border-subtle bg-white"
                />
              ) : (
                <AlertBanner
                  type="error"
                  message="Unable to render PDF preview. Use the Download button on the right."
                />
              )
            ) : (
              <div className="flex h-96 flex-col items-center justify-center rounded-2xl border border-dashed border-subtle bg-page/60 px-6 text-center">
                <FileText className="h-12 w-12 text-[#22D3EE]" />
                <p className="mt-4 font-display text-base font-semibold text-primary">
                  In-browser preview is available for PDF files only.
                </p>
                <p className="mt-1.5 max-w-sm text-xs text-secondary">
                  Download this {note.file.extension.toUpperCase()} document securely to open it on your device.
                </p>
                <Button onClick={handleDownload} loading={downloading} className="mt-6">
                  <Download className="h-4 w-4" />
                  Download {note.file.extension.toUpperCase()}
                </Button>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Details Panel */}
        <div className="space-y-5 lg:col-span-5">
          <Card>
            <CardHeader accent title="Document Details" subtitle="Verified metadata & access rules" />
            <CardContent className="space-y-5">
              <div className="flex flex-wrap items-center gap-2">
                <VisibilityBadge visibility={note.visibility} />
                <Badge
                  className="border-0 text-white"
                  style={{ backgroundColor: note.department?.accentColor || '#6366F1' }}
                >
                  {note.department?.code}
                </Badge>
                <Badge variant="neutral">Semester {note.semester}</Badge>
              </div>

              <div>
                <h1 className="font-display text-xl font-bold tracking-tight text-primary">
                  {note.title}
                </h1>
                <p className="mt-1 text-sm font-semibold text-[#4F46E5] dark:text-[#22D3EE]">
                  {note.subject}
                </p>
              </div>

              {note.description && (
                <p className="whitespace-pre-line text-sm leading-relaxed text-secondary">
                  {note.description}
                </p>
              )}

              {note.tags?.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {note.tags.map((tag) => (
                    <span
                      key={tag}
                      className="rounded-lg border border-subtle bg-page/60 px-2.5 py-1 text-xs font-medium text-secondary"
                    >
                      #{tag}
                    </span>
                  ))}
                </div>
              )}

              <div className="flex items-center gap-3 rounded-xl border border-subtle bg-page/50 p-3.5">
                <Avatar name={note.owner?.name || 'User'} size="md" />
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-primary">
                    {note.owner?.name || 'Unknown'}
                  </p>
                  <p className="text-xs text-secondary">
                    {note.owner?.department?.code || note.department?.code} Department
                  </p>
                </div>
              </div>

              <dl className="grid grid-cols-2 gap-3 rounded-xl border border-subtle bg-page/40 p-3.5 text-xs">
                <div>
                  <dt className="text-secondary">Original File</dt>
                  <dd className="mt-0.5 truncate font-semibold text-primary">
                    {note.file.originalName}
                  </dd>
                </div>
                <div>
                  <dt className="text-secondary">File Size</dt>
                  <dd className="mt-0.5 font-semibold text-primary">
                    {(note.file.sizeBytes / 1024).toFixed(1)} KB
                  </dd>
                </div>
                <div>
                  <dt className="text-secondary">Downloads</dt>
                  <dd className="mt-0.5 font-semibold text-primary">{note.downloadCount}</dd>
                </div>
                <div>
                  <dt className="text-secondary">Version</dt>
                  <dd className="mt-0.5 inline-flex items-center gap-1 font-semibold text-primary">
                    <Layers className="h-3 w-3 text-[#22D3EE]" />v{note.currentVersion || 1}
                  </dd>
                </div>
              </dl>

              <div className="flex flex-col gap-2.5 sm:flex-row">
                <Button onClick={handleDownload} loading={downloading} className="flex-1" size="lg">
                  <Download className="h-4 w-4" />
                  {downloading ? 'Downloading...' : 'Download File'}
                </Button>
                <Button variant="secondary" onClick={() => setReportOpen(true)} size="lg">
                  <Flag className="h-4 w-4 text-[#EF4444]" />
                  Report
                </Button>
              </div>

              {note.watermarkEnabled && note.file.extension === '.pdf' && (
                <p className="flex items-center gap-1.5 rounded-xl border border-[#22D3EE]/25 bg-[#22D3EE]/10 px-3 py-2 text-xs text-[#0891B2] dark:text-[#22D3EE]">
                  <ShieldCheck className="h-4 w-4 shrink-0" />
                  PDF downloads are stamped with your name and department watermark.
                </p>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader
              accent
              title={`Comments (${comments.length})`}
              subtitle="Questions & study notes from authorized readers"
              action={<MessageSquare className="h-4 w-4 text-[#22D3EE]" />}
            />
            <CardContent className="space-y-4">
              <form onSubmit={handleAddComment} className="space-y-2.5">
                <Textarea
                  id="note-comment-input"
                  label="Add a comment"
                  rows={2}
                  maxLength={1000}
                  value={commentText}
                  onChange={(e) => setCommentText(e.target.value)}
                  placeholder="Ask a question or share a quick clarification..."
                />
                <div className="flex justify-end">
                  <Button type="submit" size="sm" loading={postingComment} disabled={!commentText.trim()}>
                    <Send className="h-3.5 w-3.5" />
                    Post Comment
                  </Button>
                </div>
              </form>

              {comments.length === 0 ? (
                <p className="py-3 text-center text-xs text-secondary">
                  No comments yet. Start the discussion above.
                </p>
              ) : (
                <ul className="space-y-3">
                  {comments.map((c) => {
                    const canDelete =
                      c.isOwner ||
                      note.isOwner ||
                      user?.role === 'super_admin' ||
                      (user?.role === 'hod' && user?.department?.code === note.department?.code);
                    return (
                      <li
                        key={c.id}
                        className="rounded-xl border border-subtle bg-page/50 p-3.5 text-xs"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <Avatar name={c.author?.name || 'User'} size="sm" />
                            <div>
                              <p className="font-semibold text-primary">{c.author?.name}</p>
                              <p className="text-[11px] text-secondary">
                                {c.author?.department?.code || 'DEPT'} ·{' '}
                                {new Date(c.createdAt).toLocaleDateString()}
                              </p>
                            </div>
                          </div>
                          {canDelete && (
                            <button
                              type="button"
                              onClick={() => handleDeleteComment(c.id)}
                              aria-label="Delete comment"
                              className="rounded-lg p-1 text-secondary hover:bg-raised hover:text-[#EF4444]"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                        <p className="mt-2 whitespace-pre-line text-sm text-primary">{c.content}</p>
                      </li>
                    );
                  })}
                </ul>
              )}
            </CardContent>
          </Card>
        </div>
      </div>

      <Modal
        open={reportOpen}
        onClose={() => setReportOpen(false)}
        title="Report Study Note"
        subtitle="Help administrators keep academic materials accurate and safe."
      >
        <form onSubmit={handleReportSubmit} className="space-y-4">
          <Select
            id="report-reason"
            label="Reason"
            value={reportReason}
            onChange={(e) => setReportReason(e.target.value)}
          >
            <option value="inappropriate">Inappropriate or non-academic content</option>
            <option value="copyright">Copyright concern</option>
            <option value="wrong_subject">Wrong subject or department</option>
            <option value="spam_or_images">Image-only scan or spam</option>
            <option value="other">Other</option>
          </Select>

          <Textarea
            id="report-comment"
            label="Additional Details"
            rows={3}
            value={reportComment}
            onChange={(e) => setReportComment(e.target.value)}
            placeholder="Describe the issue briefly..."
          />

          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={() => setReportOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="danger">
              Submit Report
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
