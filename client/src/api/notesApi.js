import api from './axios';

export async function uploadNote(formData, onUploadProgress) {
  const { data } = await api.post('/notes', formData, {
    onUploadProgress,
  });
  return data.note;
}

export async function fetchNotes(params = {}) {
  const { data } = await api.get('/notes', { params });
  return data.notes;
}

export async function searchNotes(params = {}) {
  const { data } = await api.get('/notes/search', { params });
  return data.notes;
}

export async function fetchNoteById(id) {
  const { data } = await api.get(`/notes/${id}`);
  return {
    ...data.note,
    watermarkEnabled: Boolean(data.watermarkEnabled),
  };
}

export async function fetchNotePreviewBlob(id) {
  const response = await api.get(`/notes/${id}/preview`, {
    responseType: 'blob',
  });
  return response.data;
}

export async function downloadNoteFile(id, fallbackName = 'document') {
  const response = await api.get(`/notes/${id}/download`, {
    responseType: 'blob',
  });
  const blobUrl = URL.createObjectURL(response.data);
  const link = document.createElement('a');
  link.href = blobUrl;
  link.download = fallbackName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(blobUrl), 1000);
}

export async function fetchNoteComments(noteId) {
  const { data } = await api.get(`/notes/${noteId}/comments`);
  return data.comments;
}

export async function createNoteComment(noteId, content) {
  const { data } = await api.post(`/notes/${noteId}/comments`, { content });
  return data.comment;
}

export async function deleteNoteComment(noteId, commentId) {
  const { data } = await api.delete(`/notes/${noteId}/comments/${commentId}`);
  return data;
}
