//frontend-odontoledger\src\lib\api.ts
import axios from 'axios';

const api = axios.create({
  baseURL: 'http://localhost:5000/api',
  headers: { 'Content-Type': 'application/json' },
});

api.interceptors.request.use((config) => {
  if (typeof window !== 'undefined') {
    const token = localStorage.getItem('token');
    if (token) {
      config.headers = config.headers || {};
      config.headers.Authorization = `Bearer ${token}`;
    }
  }
  return config;
});

export const odontoledgerApi = {
  auth: {
    login: (data: { email: string; senha: string }) =>
      api.post('/auth/login', data),
  },
  dashboard: {
    indicadoresHoje: () => api.get('/dashboard/hoje'),
  },
};

export default api;
