import axios from 'axios';

const rawBase =
  import.meta.env.VITE_API_URL || 'https://vishwateja18-streaming.hf.space';
const apiBase = `${rawBase.replace(/\/+$/, '')}/api`;

const api = axios.create({
  baseURL: apiBase,
  timeout: 60000,
});

api.interceptors.request.use(
  (config) => {
    const token = localStorage.getItem('token');
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error) => Promise.reject(error)
);

api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response && error.response.status === 401) {
      if (
        !window.location.pathname.includes('/login') &&
        !window.location.pathname.includes('/signup')
      ) {
        localStorage.removeItem('token');
        localStorage.removeItem('user');
        window.location.href = '/login';
      }
    }
    return Promise.reject(error);
  }
);

export const authAPI = {
  signup: (data) => api.post('/auth/signup', data),
  login: (data) => api.post('/auth/login', data),
  getMe: () => api.get('/auth/me'),
};

export const projectAPI = {
  list: () => api.get('/projects'),
  get: (id) => api.get(`/projects/${id}`),
  create: (formData, onUploadProgress) =>
    api.post('/projects', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
      onUploadProgress,
    }),
  update: (id, data) => api.patch(`/projects/${id}`, data),
  delete: (id) => api.delete(`/projects/${id}`),

  basicEnhance: (id, adjustments) =>
    api.post(`/projects/${id}/basic-enhance`, adjustments),
  superResolution: (id, config) =>
    api.post(`/projects/${id}/super-resolution`, config),
  streamingSuperResolution: (id, config) =>
    api.post(`/projects/${id}/streaming-super-resolution`, config),
};

export const jobAPI = {
  getStatus: (jobId) => api.get(`/jobs/${jobId}`),
  getResultUrl: (jobId) => {
    const token = encodeURIComponent(localStorage.getItem('token') || '');
    return `${apiBase}/jobs/${jobId}/result?token=${token}`;
  },
};

export const systemAPI = {
  getHealth: () => api.get('/health'),
};

export default api;