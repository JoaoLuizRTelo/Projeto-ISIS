//frontend-odontoledger\src\lib\api.ts
import axios from "axios";
import { useAuthStore } from "@/store/auth";

const api = axios.create({
  baseURL: "http://localhost:5000/api",
  headers: { "Content-Type": "application/json" },
});

api.interceptors.request.use((config) => {
  const { token } = useAuthStore.getState();
  if (token) {
    config.headers = config.headers || {};
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401) {
      useAuthStore.getState().logout();
      if (typeof window !== "undefined") {
        window.location.href = "/login";
      }
    }
    return Promise.reject(error);
  },
);

export const odontoledgerApi = {
  auth: {
    login: (data: { email: string; senha: string }) =>
      api.post("/auth/login", data),
  },
  dashboard: {
    indicadoresHoje: () => api.get("/dashboard/hoje"),
  },
  pacientes: {
    listar: (params?: {
      pagina?: number;
      limit?: number;
      nome?: string;
      cpf?: string;
    }) => api.get("/pacientes", { params }),
    buscar: (id: number) => api.get(`/pacientes/${id}`),
    cadastrar: (data: Record<string, string>) => api.post("/pacientes", data),
    atualizar: (id: number, data: Record<string, string>) =>
      api.put(`/pacientes/${id}`, data),
  },
  debitos: {
    listarTodos: () => api.get("/debitos"),
    listarPorPaciente: (pacienteId: number) =>
      api.get(`/debitos/paciente/${pacienteId}`),
    criar: (data: Record<string, unknown>) => api.post("/debitos", data),
    atualizar: (id: number, data: Record<string, unknown>) =>
      api.put(`/debitos/${id}`, data),
    registrarPagamento: (
      id: number,
      valorPago: number,
      isPermuta?: boolean,
      descricaoPermuta?: string,
      formaPagamentoId?: number,
    ) =>
      api.post(`/debitos/${id}/pagamento`, {
        valor_pago: valorPago,
        is_permuta: isPermuta ?? false,
        descricao_permuta: descricaoPermuta ?? "",
        forma_pagamento_id: formaPagamentoId,
      }),
  },
  pagamentos: {
    listarFormas: () => api.get("/pagamentos/formas"),
  },
  agendamentos: {
    listar: (params?: {
      data?: string;
      dentista_id?: number;
      status?: string;
    }) => api.get("/agendamentos", { params }),
    criar: (data: {
      paciente_id: number;
      dentista_id: number;
      data_agendamento: string;
      hora_agendamento: string;
      tipo_consulta?: string;
    }) => api.post("/agendamentos", data),
  },
};

export default api;
