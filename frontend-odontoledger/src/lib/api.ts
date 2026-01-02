import axios from 'axios';

const api = axios.create({
  baseURL: 'http://localhost:5000/api',
  headers: { 'Content-Type': 'application/json' }
});

// Interceptor pra token
api.interceptors.request.use(config => {
  const token = localStorage.getItem('token');
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

export const odontoledgerApi = {
  auth: {
    login: (data: { email: string; senha: string }) => api.post('/auth/login', data)
  },
  pacientes: {
    list: (page = 1, limit = 10) => api.get(`/pacientes?pagina=${page}&limit=${limit}`),
    create: (data: any) => api.post('/pacientes', data),
    get: (id: number) => api.get(`/pacientes/${id}`),
    update: (id: number, data: any) => api.put(`/pacientes/${id}`, data)
  },
  debitos: {
    listPaciente: (pacienteId: number) => api.get(`/debitos/paciente/${pacienteId}`)
  }
};

export default api;
