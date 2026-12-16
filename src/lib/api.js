import { getToken } from './auth';

const API_BASE = import.meta.env.VITE_API_URL ?? '';

async function request(path, options = {}) {
  try {
    const token = getToken();
    const res = await fetch(`${API_BASE}${path}`, {
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...options.headers,
      },
      ...options,
    });
    const data = await res.json().catch(() => null);
    if (res.status === 401 && path !== '/api/login' && path !== '/api/logout') {
      window.dispatchEvent(new Event('auth:expired'));
    }
    if (!res.ok) {
      return { data: null, error: { message: data?.error || res.statusText, status: res.status } };
    }
    return { data, error: null };
  } catch {
    return { data: null, error: { message: 'Não foi possível conectar ao servidor.' } };
  }
}

export const api = {
  login: ({ username, password, remember }) =>
    request('/api/login', { method: 'POST', body: JSON.stringify({ username, password, remember }) }),
  logout: () => request('/api/logout', { method: 'POST', body: '{}' }),
  changePassword: ({ current, next }) =>
    request('/api/password', { method: 'PUT', body: JSON.stringify({ current, next }) }),
  me: () => request('/api/me'),
  getTrips: () => request('/api/trips'),
  createTrip: (trip) => request('/api/trips', { method: 'POST', body: JSON.stringify(trip) }),
  updateTrip: (id, trip) => request(`/api/trips/${id}`, { method: 'PUT', body: JSON.stringify(trip) }),
  cancelTrip: (id) => request(`/api/trips/${id}/cancel`, { method: 'PATCH', body: '{}' }),
  restoreTrip: (id) => request(`/api/trips/${id}/restore`, { method: 'PATCH', body: '{}' }),
  saveTripNotes: (id, notes) =>
    request(`/api/trips/${id}/notes`, { method: 'PATCH', body: JSON.stringify({ notes }) }),
  deleteTrip: (id) => request(`/api/trips/${id}`, { method: 'DELETE' }),
  generateWeek: () => request('/api/trips/generate-week', { method: 'POST', body: '{}' }),
  getSchedule: () => request('/api/schedule'),
  saveSchedule: (rules) =>
    request('/api/schedule', { method: 'PUT', body: JSON.stringify({ rules }) }),
  getPeople: () => request('/api/people'),
  getDuplicates: () => request('/api/duplicates'),
  mergePeople: ({ keepId, removeId }) =>
    request('/api/duplicates/merge', { method: 'POST', body: JSON.stringify({ keep_id: keepId, remove_id: removeId }) }),
  markDistinct: (ids) => request('/api/duplicates/distinct', { method: 'POST', body: JSON.stringify({ ids }) }),
  undoMerge: (id) => request(`/api/duplicates/merges/${id}/undo`, { method: 'POST', body: '{}' }),
  getReferences: () => request('/api/references'),
  renameReference: ({ side, label, to }) =>
    request('/api/references', { method: 'PATCH', body: JSON.stringify({ side, label, to }) }),
  moveReference: ({ side, label }) =>
    request('/api/references/move', { method: 'POST', body: JSON.stringify({ side, label }) }),
  getPerson: (id) => request(`/api/people/${id}`),
  createPerson: (person) => request('/api/people', { method: 'POST', body: JSON.stringify(person) }),
  updatePerson: (id, person) =>
    request(`/api/people/${id}`, { method: 'PUT', body: JSON.stringify(person) }),
  deletePerson: (id) => request(`/api/people/${id}`, { method: 'DELETE' }),
  getPassengers: (tripId) => request(`/api/trips/${tripId}/passengers`),
  getTripGroups: (tripId) => request(`/api/trips/${tripId}/groups`),
  saveTripGroup: (tripId, group) =>
    request(`/api/trips/${tripId}/groups`, { method: 'PUT', body: JSON.stringify(group) }),
  resetTripGroup: (tripId, id = null) =>
    request(`/api/trips/${tripId}/groups/reset`, { method: 'POST', body: JSON.stringify({ id }) }),
  addPassenger: (tripId, payload) =>
    request(`/api/trips/${tripId}/passengers`, { method: 'POST', body: JSON.stringify(payload) }),
  setPassengerPayment: (id, isPaid) =>
    request(`/api/passengers/${id}/payment`, {
      method: 'PATCH',
      body: JSON.stringify({ is_paid: isPaid }),
    }),
  setPassengerCancelled: (id, isCancelled) =>
    request(`/api/passengers/${id}/cancel`, {
      method: 'PATCH',
      body: JSON.stringify({ is_cancelled: isCancelled }),
    }),
  setPassengerFlagged: (id, isFlagged) =>
    request(`/api/passengers/${id}/flag`, {
      method: 'PATCH',
      body: JSON.stringify({ is_flagged: isFlagged }),
    }),
  deletePassenger: (id) => request(`/api/passengers/${id}`, { method: 'DELETE' }),
  getWhatsapp: () => request('/api/settings/whatsapp'),
  saveWhatsapp: (phone) =>
    request('/api/settings/whatsapp', { method: 'PUT', body: JSON.stringify({ phone }) }),
};
