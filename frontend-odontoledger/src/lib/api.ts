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
    alterarSenha: (data: { senha_atual: string; nova_senha: string }) =>
      api.post("/auth/alterar-senha", data),
  },
  notificacoes: {
    listar: (params?: { nao_lidas?: boolean; limit?: number }) =>
      api.get("/notificacoes", { params }),
    contagem: () => api.get("/notificacoes/contagem"),
    marcarComoLida: (id: number) => api.patch(`/notificacoes/${id}/lida`),
    marcarTodasComoLidas: () => api.patch("/notificacoes/lidas"),
    rotinaDiaria: () => api.post("/notificacoes/rotina-diaria"),
  },
  procedimentos: {
    listar: (params?: { incluir_inativos?: boolean }) =>
      api.get("/procedimentos", { params }),
    buscar: (id: number) => api.get(`/procedimentos/${id}`),
    criar: (data: {
      nome: string;
      descricao?: string;
      valor_padrao: number | string;
      tempo_estimado_minutos?: number | null;
    }) => api.post("/procedimentos", data),
    atualizar: (
      id: number,
      data: {
        nome?: string;
        descricao?: string;
        valor_padrao?: number | string;
        tempo_estimado_minutos?: number | null;
        ativo?: boolean;
      },
    ) => api.put(`/procedimentos/${id}`, data),
    desativar: (id: number) => api.delete(`/procedimentos/${id}`),

    // Procedimentos de um agendamento (passo 4 da Fig. 3 do TCC).
    listarDoAgendamento: (agendamentoId: number) =>
      api.get(`/agendamentos/${agendamentoId}/procedimentos`),
    definirDoAgendamento: (
      agendamentoId: number,
      procedimentos: Array<{
        procedimento_id: number;
        valor_realizado?: number | string;
        realizado?: boolean;
      }>,
    ) =>
      api.put(`/agendamentos/${agendamentoId}/procedimentos`, {
        procedimentos,
      }),
    marcarRealizado: (vinculoId: number, realizado: boolean) =>
      api.patch(`/agendamentos/procedimento/${vinculoId}/realizado`, {
        realizado,
      }),
  },
  historico: {
    listarPorPaciente: (pacienteId: number) =>
      api.get(`/pacientes/${pacienteId}/historico`),
    buscar: (id: number) => api.get(`/historico/${id}`),
    criar: (
      pacienteId: number,
      data: {
        data_consulta: string;
        dentista_id?: number;
        queixa_principal?: string;
        diagnostico?: string;
        odontograma?: string;
        tratamento_realizado?: string;
        medicacoes?: string;
        observacoes?: string;
        proxima_consulta?: string | null;
      },
    ) => api.post(`/pacientes/${pacienteId}/historico`, data),
    atualizar: (
      id: number,
      data: Record<string, string | number | null | undefined>,
    ) => api.put(`/historico/${id}`, data),
  },
  usuarios: {
    listar: (params?: { incluir_inativos?: boolean }) =>
      api.get("/usuarios", { params }),
    listarDentistas: () => api.get("/usuarios/dentistas"),
    buscar: (id: number) => api.get(`/usuarios/${id}`),
    criar: (data: {
      nome: string;
      email: string;
      senha: string;
      tipo_usuario: string;
    }) => api.post("/usuarios", data),
    atualizar: (
      id: number,
      data: {
        nome?: string;
        email?: string;
        senha?: string;
        tipo_usuario?: string;
        ativo?: boolean;
      },
    ) => api.put(`/usuarios/${id}`, data),
    desativar: (id: number) => api.delete(`/usuarios/${id}`),
  },
  dashboard: {
    indicadoresHoje: () => api.get("/dashboard/hoje"),
    painel: (meses = 6) => api.get("/dashboard/painel", { params: { meses } }),
    listarMetas: (ano?: number) =>
      api.get("/dashboard/metas", { params: ano ? { ano } : undefined }),
    definirMeta: (
      mes: string,
      data: { valor_meta: number; observacao?: string },
    ) => api.put(`/dashboard/metas/${mes}`, data),
    removerMeta: (mes: string) => api.delete(`/dashboard/metas/${mes}`),
  },
  relatorios: {
    recebimentos: (params: Record<string, string | number | undefined>) =>
      api.get("/relatorios/recebimentos", { params }),
    debitos: (params: Record<string, string | number | undefined>) =>
      api.get("/relatorios/debitos", { params }),
  },
  cobrancas: {
    inadimplentes: () => api.get("/cobrancas/inadimplentes"),
    lembrete: (pacienteId: number) =>
      api.get(`/cobrancas/lembrete/${pacienteId}`),
    registrarEnvio: (pacienteId: number, data: { canal: string }) =>
      api.post(`/cobrancas/lembrete/${pacienteId}/envio`, data),
  },
  pacientes: {
    listar: (params?: {
      pagina?: number;
      limit?: number;
      nome?: string;
      cpf?: string;
      situacao?: "ativos" | "inativos" | "todos";
    }) => api.get("/pacientes", { params }),
    buscar: (id: number) => api.get(`/pacientes/${id}`),
    cadastrar: (data: Record<string, string>) => api.post("/pacientes", data),
    atualizar: (id: number, data: Record<string, string>) =>
      api.put(`/pacientes/${id}`, data),
    inativar: (id: number, motivo: string) =>
      api.post(`/pacientes/${id}/inativar`, { motivo }),
    reativar: (id: number) => api.post(`/pacientes/${id}/reativar`),
    // LGPD
    consentimentos: (id: number) => api.get(`/pacientes/${id}/consentimentos`),
    registrarConsentimento: (
      id: number,
      data: { finalidade: string; concedido: boolean; observacao?: string },
    ) => api.post(`/pacientes/${id}/consentimentos`, data),
    exportar: (id: number) =>
      api.get(`/pacientes/${id}/exportar`, { responseType: "blob" }),
    anonimizar: (id: number) => api.post(`/pacientes/${id}/anonimizar`),
  },
  auditoria: {
    listar: (params: Record<string, string | number | undefined>) =>
      api.get("/auditoria", { params }),
  },
  debitos: {
    listarTodos: (params?: { pagina?: number; limit?: number }) =>
      api.get("/debitos", { params }),
    listarPorPaciente: (pacienteId: number) =>
      api.get(`/debitos/paciente/${pacienteId}`),
    // `valorTotalDebito` do Paciente (Fig. 4) — derivado de SUM(saldo_devedor).
    totalDoPaciente: (pacienteId: number) =>
      api.get(`/debitos/paciente/${pacienteId}/total`),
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
      data_inicio?: string;
      data_fim?: string;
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
    atualizar: (
      id: number,
      data: {
        paciente_id?: number;
        data_agendamento?: string;
        hora_agendamento?: string;
        tipo_consulta?: string;
        status?: string;
      },
    ) => api.put(`/agendamentos/${id}`, data),
    cancelar: (id: number, motivoCancelamento?: string) =>
      api.post(`/agendamentos/${id}/cancelar`, {
        motivo_cancelamento: motivoCancelamento,
      }),
    confirmar: (id: number) => api.post(`/agendamentos/${id}/confirmar`),
    realizar: (id: number) => api.post(`/agendamentos/${id}/realizar`),
  },
  parcelamentos: {
    listar: (params?: { status?: string; paciente_id?: number }) =>
      api.get("/parcelamentos", { params }),
    buscar: (id: number) => api.get(`/parcelamentos/${id}`),
    criar: (data: {
      paciente_id: number;
      valor_total: number;
      quantidade_parcelas: number;
      taxa_juros?: number;
      data_primeiro_vencimento: string;
      debito_id?: number;
      valor_entrada?: number;
      forma_pagamento_id?: number;
      observacoes?: string;
    }) => api.post("/parcelamentos", data),
    // Gerador de contratos (objetivo 1.2.2 do TCC) — PDF autenticado.
    contrato: (id: number) =>
      api.get(`/parcelamentos/${id}/contrato`, { responseType: "blob" }),
    atualizar: (id: number, data: { observacoes?: string }) =>
      api.put(`/parcelamentos/${id}`, data),
    quitar: (
      id: number,
      data: {
        forma_pagamento_id?: number;
        valor_total_pago?: number;
        observacao?: string;
      },
    ) => api.post(`/parcelamentos/${id}/quitar`, data),
    cancelar: (id: number) => api.post(`/parcelamentos/${id}/cancelar`),
    pagarParcela: (
      parcelaId: number,
      data: {
        valor_pago: number;
        forma_pagamento_id?: number;
        observacao?: string;
      },
    ) => api.post(`/parcelamentos/parcela/${parcelaId}/pagar`, data),
    listarProximas: (dias?: number) =>
      api.get("/parcelamentos/proximas", { params: { dias } }),
  },
};

export default api;
