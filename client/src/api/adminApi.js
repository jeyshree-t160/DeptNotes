import api from './axios';

export async function fetchAdminUsers(params = {}) {
  const { data } = await api.get('/admin/users', { params });
  return data.users;
}

export async function updateAdminUserStatus(id, payload) {
  const { data } = await api.patch(`/admin/users/${id}/status`, payload);
  return data.user;
}

export async function fetchAdminSettings() {
  const { data } = await api.get('/admin/settings');
  return data.settings;
}

export async function updateAdminSettings(payload) {
  const { data } = await api.patch('/admin/settings', payload);
  return data.settings;
}

export async function fetchRoster(params = {}) {
  const { data } = await api.get('/admin/roster', { params });
  return data.entries;
}

export async function createRosterEntry(payload) {
  const { data } = await api.post('/admin/roster', payload);
  return data.entry;
}

export async function importRosterCsv({ file, csvText }) {
  if (file) {
    const fd = new FormData();
    fd.append('file', file);
    const { data } = await api.post('/admin/roster/import', fd);
    return data;
  }
  const { data } = await api.post('/admin/roster/import', { csvText });
  return data;
}

export async function deleteRosterEntry(id) {
  const { data } = await api.delete(`/admin/roster/${id}`);
  return data;
}

export async function fetchStudents(params = {}) {
  const { data } = await api.get('/admin/students', { params });
  return data.students;
}

export async function previewStudentLifecycle(payload) {
  if (payload.file) {
    const fd = new FormData();
    fd.append('file', payload.file);
    fd.append('targetLifecycle', payload.targetLifecycle || 'graduated');
    fd.append('removalMode', payload.removalMode || 'deactivate');
    const { data } = await api.post('/admin/students/preview-action', fd);
    return data;
  }
  const { data } = await api.post('/admin/students/preview-action', payload);
  return data;
}

export async function executeStudentLifecycle(payload) {
  if (payload.file) {
    const fd = new FormData();
    fd.append('file', payload.file);
    fd.append('targetLifecycle', payload.targetLifecycle || 'graduated');
    fd.append('removalMode', payload.removalMode || 'deactivate');
    if (payload.notesAction) fd.append('notesAction', payload.notesAction);
    if (payload.confirmationText) fd.append('confirmationText', payload.confirmationText);
    const { data } = await api.post('/admin/students/bulk-action', fd);
    return data;
  }
  const { data } = await api.post('/admin/students/bulk-action', payload);
  return data;
}

export async function promoteStudentBatch(payload) {
  const { data } = await api.post('/admin/students/promote-batch', payload);
  return data;
}

export async function restoreStudentAccount(id) {
  const { data } = await api.post(`/admin/students/${id}/restore`);
  return data.student;
}

export async function exportStudentsCsvFile(params = {}) {
  const response = await api.get('/admin/students/export', {
    params,
    responseType: 'blob',
  });
  const blobUrl = URL.createObjectURL(response.data);
  const link = document.createElement('a');
  link.href = blobUrl;
  link.download = 'students-export.csv';
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(blobUrl), 1000);
}
