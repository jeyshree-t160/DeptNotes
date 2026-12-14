import api from './axios';

export async function fetchAnnouncements(params = {}) {
  const { data } = await api.get('/announcements', { params });
  return data.announcements;
}

export async function fetchUnreadAnnouncements() {
  const { data } = await api.get('/announcements/unread-count');
  return data;
}

export async function markAnnouncementRead(id) {
  const { data } = await api.post(`/announcements/${id}/read`);
  return data;
}

export async function markAllAnnouncementsRead() {
  const { data } = await api.post('/announcements/read-all');
  return data;
}

export async function createAnnouncement(formData) {
  const { data } = await api.post('/announcements', formData);
  return data.announcement;
}

export async function updateAnnouncement(id, payload) {
  const { data } = await api.patch(`/announcements/${id}`, payload);
  return data.announcement;
}

export async function deleteAnnouncement(id) {
  const { data } = await api.delete(`/announcements/${id}`);
  return data;
}

export async function downloadAnnouncementAttachment(id, fallbackName = 'attachment') {
  const response = await api.get(`/announcements/${id}/attachment`, {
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
