"use client";

import { useEffect, useState, useCallback, useRef } from "react";
import { odontoledgerApi } from "@/lib/api";
import { useAuthStore } from "@/store/auth";

interface Agendamento {
  id: number;
  paciente_id: number;
  dentista_id: number;
  paciente_nome: string;
  dentista_nome: string;
  data_agendamento: string;
  hora_agendamento: string;
  tipo_consulta: string;
  status: string;
}

interface PacienteOpcao {
  id: number;
  nome: string;
  cpf: string;
}

const TIPOS_CONSULTA = [
  "Consulta",
  "Retorno",
  "Avaliação",
  "Urgência",
  "Limpeza",
  "Extração",
  "Ortodontia",
];

const STATUS_OPTIONS = [
  { value: "", label: "Todos os status" },
  { value: "agendado", label: "Agendado" },
  { value: "confirmado", label: "Confirmado" },
  { value: "cancelado", label: "Cancelado" },
  { value: "realizado", label: "Realizado" },
];

function statusBadge(status: string) {
  const map: Record<string, string> = {
    agendado: "bg-blue-100 text-blue-700",
    confirmado: "bg-green-100 text-green-700",
    cancelado: "bg-red-100 text-red-700",
    realizado: "bg-slate-100 text-slate-600",
  };
  const cls = map[status] ?? "bg-yellow-100 text-yellow-700";
  return (
    <span
      className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium capitalize ${cls}`}
    >
      {status || "—"}
    </span>
  );
}

function horaFormatada(hora: string) {
  if (!hora) return "—";
  return hora.slice(0, 5);
}

function dataFormatada(data: string) {
  if (!data) return "—";
  const [ano, mes, dia] = data.split("-");
  return `${dia}/${mes}/${ano}`;
}

function hoje() {
  return new Date().toISOString().split("T")[0];
}

function maskCPF(value: string) {
  return value
    .replace(/\D/g, "")
    .slice(0, 11)
    .replace(/(\d{3})(\d)/, "$1.$2")
    .replace(/(\d{3})(\d)/, "$1.$2")
    .replace(/(\d{3})(\d{1,2})$/, "$1-$2");
}

function maskTelefone(value: string) {
  const digits = value.replace(/\D/g, "").slice(0, 11);
  if (digits.length <= 10)
    return digits.replace(/(\d{2})(\d{4})(\d{0,4})/, "($1) $2-$3");
  return digits.replace(/(\d{2})(\d{5})(\d{0,4})/, "($1) $2-$3");
}

function useDebounce<T>(value: T, delay = 350): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(t);
  }, [value, delay]);
  return debounced;
}

export default function AgendamentosPage() {
  const { usuario } = useAuthStore();

  // Filtros
  const [dataFiltro, setDataFiltro] = useState(hoje());
  const [statusFiltro, setStatusFiltro] = useState("");

  // Listagem
  const [agendamentos, setAgendamentos] = useState<Agendamento[]>([]);
  const [loading, setLoading] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  // Modal de criação
  const [modalAberto, setModalAberto] = useState(false);
  const [formData, setFormData] = useState({
    data_agendamento: hoje(),
    hora_agendamento: "",
    tipo_consulta: "Consulta",
  });
  const [pacienteBusca, setPacienteBusca] = useState("");
  const [pacienteSelecionado, setPacienteSelecionado] =
    useState<PacienteOpcao | null>(null);
  const [pacienteOpcoes, setPacienteOpcoes] = useState<PacienteOpcao[]>([]);
  const [loadingPacientes, setLoadingPacientes] = useState(false);
  const [dropdownVisivel, setDropdownVisivel] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [erroModal, setErroModal] = useState<string | null>(null);
  const [sucessoMsg, setSucessoMsg] = useState<string | null>(null);

  // Sub-formulário de cadastro de paciente
  const [cadastrandoPaciente, setCadastrandoPaciente] = useState(false);
  const [novoPacienteForm, setNovoPacienteForm] = useState({
    nome: "",
    cpf: "",
    data_nascimento: "",
    telefone: "",
    email: "",
  });
  const [salvandoPaciente, setSalvandoPaciente] = useState(false);
  const [erroCadastroPaciente, setErroCadastroPaciente] = useState<
    string | null
  >(null);

  const pacienteBuscaDebounced = useDebounce(pacienteBusca);
  const dropdownRef = useRef<HTMLDivElement>(null);

  // Fecha dropdown ao clicar fora
  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (
        dropdownRef.current &&
        !dropdownRef.current.contains(e.target as Node)
      ) {
        setDropdownVisivel(false);
      }
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

  const fetchAgendamentos = useCallback(async () => {
    setLoading(true);
    setErro(null);
    try {
      const params: Record<string, unknown> = {};
      if (dataFiltro) params.data = dataFiltro;
      if (statusFiltro) params.status = statusFiltro;
      const resp = await odontoledgerApi.agendamentos.listar(
        params as Parameters<typeof odontoledgerApi.agendamentos.listar>[0],
      );
      setAgendamentos(resp.data.agendamentos ?? []);
    } catch {
      setErro("Erro ao carregar agendamentos.");
    } finally {
      setLoading(false);
    }
  }, [dataFiltro, statusFiltro]);

  useEffect(() => {
    fetchAgendamentos();
  }, [fetchAgendamentos]);

  // Busca pacientes conforme o usuário digita no modal
  useEffect(() => {
    if (!pacienteBuscaDebounced || pacienteSelecionado) {
      if (!pacienteBuscaDebounced) setPacienteOpcoes([]);
      return;
    }
    setLoadingPacientes(true);
    odontoledgerApi.pacientes
      .listar({ nome: pacienteBuscaDebounced, limit: 8 })
      .then((resp) => {
        setPacienteOpcoes(resp.data.pacientes ?? []);
        setDropdownVisivel(true);
      })
      .catch(() => setPacienteOpcoes([]))
      .finally(() => setLoadingPacientes(false));
  }, [pacienteBuscaDebounced, pacienteSelecionado]);

  function abrirModal() {
    setFormData({
      data_agendamento: dataFiltro || hoje(),
      hora_agendamento: "",
      tipo_consulta: "Consulta",
    });
    setPacienteBusca("");
    setPacienteSelecionado(null);
    setPacienteOpcoes([]);
    setErroModal(null);
    setSucessoMsg(null);
    setCadastrandoPaciente(false);
    setNovoPacienteForm({
      nome: "",
      cpf: "",
      data_nascimento: "",
      telefone: "",
      email: "",
    });
    setErroCadastroPaciente(null);
    setModalAberto(true);
  }

  function fecharModal() {
    setModalAberto(false);
  }

  async function handleCadastrarPaciente() {
    if (
      !novoPacienteForm.nome ||
      !novoPacienteForm.cpf ||
      !novoPacienteForm.data_nascimento
    ) {
      setErroCadastroPaciente(
        "Nome, CPF e data de nascimento são obrigatórios.",
      );
      return;
    }
    setSalvandoPaciente(true);
    setErroCadastroPaciente(null);
    try {
      const payload: Record<string, string> = {
        nome: novoPacienteForm.nome,
        cpf: novoPacienteForm.cpf,
        data_nascimento: novoPacienteForm.data_nascimento,
      };
      if (novoPacienteForm.telefone)
        payload.telefone = novoPacienteForm.telefone;
      if (novoPacienteForm.email) payload.email = novoPacienteForm.email;
      const resp = await odontoledgerApi.pacientes.cadastrar(payload);
      const criado = resp.data.paciente;
      setPacienteSelecionado({
        id: criado.id,
        nome: criado.nome,
        cpf: criado.cpf,
      });
      setPacienteBusca(criado.nome);
      setDropdownVisivel(false);
      setCadastrandoPaciente(false);
      setNovoPacienteForm({
        nome: "",
        cpf: "",
        data_nascimento: "",
        telefone: "",
        email: "",
      });
    } catch (err: unknown) {
      const axiosErr = err as {
        response?: { data?: { mensagem?: string; erro?: string } };
      };
      setErroCadastroPaciente(
        axiosErr?.response?.data?.mensagem ||
          axiosErr?.response?.data?.erro ||
          "Erro ao cadastrar paciente.",
      );
    } finally {
      setSalvandoPaciente(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!pacienteSelecionado) {
      setErroModal("Selecione um paciente.");
      return;
    }
    if (!formData.hora_agendamento) {
      setErroModal("Informe o horário.");
      return;
    }
    if (!usuario) {
      setErroModal("Sessão expirada. Faça login novamente.");
      return;
    }

    setSalvando(true);
    setErroModal(null);
    try {
      await odontoledgerApi.agendamentos.criar({
        paciente_id: pacienteSelecionado.id,
        dentista_id: usuario.id,
        data_agendamento: formData.data_agendamento,
        hora_agendamento: formData.hora_agendamento,
        tipo_consulta: formData.tipo_consulta,
      });
      setSucessoMsg("Agendamento criado com sucesso!");
      fetchAgendamentos();
      setTimeout(() => {
        fecharModal();
        setSucessoMsg(null);
      }, 1200);
    } catch (err: unknown) {
      const axiosErr = err as {
        response?: { data?: { mensagem?: string; erro?: string } };
      };
      const msg =
        axiosErr?.response?.data?.mensagem ||
        axiosErr?.response?.data?.erro ||
        "Erro ao criar agendamento.";
      setErroModal(msg);
    } finally {
      setSalvando(false);
    }
  }

  const totalExibido = agendamentos.length;

  return (
    <div className="min-h-screen bg-slate-50 p-6">
      <div className="max-w-5xl mx-auto">
        {/* Cabeçalho */}
        <div className="mb-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-slate-800">Agendamentos</h1>
            <p className="text-sm text-slate-500 mt-0.5">
              {dataFiltro ? `${dataFormatada(dataFiltro)} · ` : ""}
              {totalExibido > 0
                ? `${totalExibido} agendamento${totalExibido !== 1 ? "s" : ""}`
                : "Nenhum agendamento"}
            </p>
          </div>
          <button
            onClick={abrirModal}
            className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 transition-colors"
          >
            + Novo Agendamento
          </button>
        </div>

        {/* Filtros */}
        <div className="flex flex-col sm:flex-row gap-3 mb-5">
          <div className="flex flex-col gap-1">
            <label className="text-xs font-medium text-slate-500 uppercase tracking-wide">
              Data
            </label>
            <input
              type="date"
              value={dataFiltro}
              onChange={(e) => setDataFiltro(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
          <div className="flex flex-col gap-1">
            <label className="text-xs font-medium text-slate-500 uppercase tracking-wide">
              Status
            </label>
            <select
              value={statusFiltro}
              onChange={(e) => setStatusFiltro(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            >
              {STATUS_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
          {dataFiltro && (
            <div className="flex items-end">
              <button
                onClick={() => setDataFiltro("")}
                className="px-3 py-2 text-sm text-slate-500 hover:text-slate-700 hover:bg-slate-100 rounded-lg transition-colors"
              >
                Ver todos
              </button>
            </div>
          )}
        </div>

        {/* Erro */}
        {erro && (
          <div className="mb-4 p-3 bg-red-100 text-red-700 rounded-lg text-sm">
            {erro}
          </div>
        )}

        {/* Tabela */}
        <div className="bg-white shadow overflow-hidden rounded-lg">
          {loading ? (
            <div className="flex items-center justify-center py-16 text-slate-400 text-sm">
              Carregando...
            </div>
          ) : agendamentos.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-16 text-slate-400">
              <svg
                className="w-10 h-10 mb-3 text-slate-300"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={1.5}
                  d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z"
                />
              </svg>
              <p className="text-sm">Nenhum agendamento encontrado</p>
              {dataFiltro && (
                <p className="text-xs mt-1 text-slate-400">
                  para {dataFormatada(dataFiltro)}
                </p>
              )}
            </div>
          ) : (
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-100 bg-slate-50 text-left">
                  <th className="px-4 py-3 font-medium text-slate-500">
                    Horário
                  </th>
                  <th className="px-4 py-3 font-medium text-slate-500">
                    Paciente
                  </th>
                  <th className="px-4 py-3 font-medium text-slate-500 hidden md:table-cell">
                    Tipo
                  </th>
                  <th className="px-4 py-3 font-medium text-slate-500 hidden lg:table-cell">
                    Dentista
                  </th>
                  {!dataFiltro && (
                    <th className="px-4 py-3 font-medium text-slate-500 hidden sm:table-cell">
                      Data
                    </th>
                  )}
                  <th className="px-4 py-3 font-medium text-slate-500">
                    Status
                  </th>
                </tr>
              </thead>
              <tbody>
                {agendamentos.map((ag, i) => (
                  <tr
                    key={ag.id}
                    className={`hover:bg-blue-50 transition-colors border-b border-slate-100 ${i % 2 === 0 ? "" : "bg-slate-50/40"}`}
                  >
                    <td className="px-4 py-3 font-mono text-slate-700 font-medium">
                      {horaFormatada(ag.hora_agendamento)}
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-medium text-slate-800">
                        {ag.paciente_nome}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-slate-600 hidden md:table-cell">
                      {ag.tipo_consulta || "—"}
                    </td>
                    <td className="px-4 py-3 text-slate-600 hidden lg:table-cell">
                      {ag.dentista_nome || "—"}
                    </td>
                    {!dataFiltro && (
                      <td className="px-4 py-3 text-slate-600 hidden sm:table-cell">
                        {dataFormatada(ag.data_agendamento)}
                      </td>
                    )}
                    <td className="px-4 py-3">{statusBadge(ag.status)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {/* Modal de novo agendamento */}
      {modalAberto && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          {/* Overlay */}
          <div className="absolute inset-0 bg-black/40" onClick={fecharModal} />

          {/* Dialog */}
          <div className="relative bg-white rounded-xl shadow-xl w-full max-w-md p-6 z-10">
            <div className="flex items-center justify-between mb-5">
              <h2 className="text-lg font-semibold text-slate-800">
                Novo Agendamento
              </h2>
              <button
                onClick={fecharModal}
                className="text-slate-400 hover:text-slate-600 transition-colors"
              >
                <svg
                  className="w-5 h-5"
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M6 18L18 6M6 6l12 12"
                  />
                </svg>
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              {/* Paciente */}
              <div ref={dropdownRef} className="relative">
                <label className="block text-sm font-medium text-slate-700 mb-1">
                  Paciente <span className="text-red-500">*</span>
                </label>
                {pacienteSelecionado ? (
                  <div className="flex items-center justify-between rounded-lg border border-slate-300 bg-slate-50 px-3 py-2.5">
                    <div>
                      <span className="text-sm font-medium text-slate-800">
                        {pacienteSelecionado.nome}
                      </span>
                      <span className="ml-2 text-xs text-slate-400">
                        {pacienteSelecionado.cpf}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setPacienteSelecionado(null);
                        setPacienteBusca("");
                        setPacienteOpcoes([]);
                      }}
                      className="text-slate-400 hover:text-slate-600 ml-2"
                    >
                      <svg
                        className="w-4 h-4"
                        fill="none"
                        stroke="currentColor"
                        viewBox="0 0 24 24"
                      >
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          strokeWidth={2}
                          d="M6 18L18 6M6 6l12 12"
                        />
                      </svg>
                    </button>
                  </div>
                ) : (
                  <>
                    <input
                      type="text"
                      placeholder="Digite o nome do paciente..."
                      value={pacienteBusca}
                      onChange={(e) => {
                        setPacienteBusca(e.target.value);
                        if (!e.target.value) setDropdownVisivel(false);
                      }}
                      onFocus={() =>
                        pacienteOpcoes.length > 0 && setDropdownVisivel(true)
                      }
                      className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                      autoComplete="off"
                    />
                    {loadingPacientes && (
                      <div className="absolute right-3 top-9 text-slate-400 text-xs">
                        Buscando...
                      </div>
                    )}
                    {dropdownVisivel && pacienteOpcoes.length > 0 && (
                      <ul className="absolute z-20 w-full mt-1 bg-white border border-slate-200 rounded-lg shadow-lg max-h-48 overflow-y-auto">
                        {pacienteOpcoes.map((p) => (
                          <li
                            key={p.id}
                            onClick={() => {
                              setPacienteSelecionado(p);
                              setPacienteBusca(p.nome);
                              setDropdownVisivel(false);
                            }}
                            className="flex items-center justify-between px-3 py-2.5 hover:bg-blue-50 cursor-pointer border-b border-slate-50 last:border-b-0"
                          >
                            <span className="text-sm font-medium text-slate-800">
                              {p.nome}
                            </span>
                            <span className="text-xs text-slate-400 ml-2">
                              {p.cpf}
                            </span>
                          </li>
                        ))}
                      </ul>
                    )}
                    {dropdownVisivel &&
                      pacienteOpcoes.length === 0 &&
                      pacienteBusca.length > 1 &&
                      !loadingPacientes && (
                        <div className="absolute z-30 w-full mt-1 bg-white border border-slate-200 rounded-lg shadow-sm">
                          {!cadastrandoPaciente ? (
                            <div className="px-3 py-2.5 flex items-center justify-between">
                              <span className="text-sm text-slate-400">
                                Nenhum paciente encontrado
                              </span>
                              <button
                                type="button"
                                onClick={() => {
                                  setCadastrandoPaciente(true);
                                  setNovoPacienteForm((f) => ({
                                    ...f,
                                    nome: pacienteBusca,
                                  }));
                                  setErroCadastroPaciente(null);
                                }}
                                className="ml-3 text-xs font-medium text-blue-600 hover:text-blue-800 whitespace-nowrap"
                              >
                                + Cadastrar paciente
                              </button>
                            </div>
                          ) : (
                            <div
                              className="p-3 space-y-2"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <p className="text-xs font-semibold text-slate-600 mb-1">
                                Cadastrar novo paciente
                              </p>
                              <input
                                type="text"
                                placeholder="Nome *"
                                value={novoPacienteForm.nome}
                                onChange={(e) =>
                                  setNovoPacienteForm((f) => ({
                                    ...f,
                                    nome: e.target.value,
                                  }))
                                }
                                className="w-full rounded border border-slate-300 px-2.5 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                              />
                              <input
                                type="text"
                                placeholder="CPF *"
                                value={novoPacienteForm.cpf}
                                onChange={(e) =>
                                  setNovoPacienteForm((f) => ({
                                    ...f,
                                    cpf: maskCPF(e.target.value),
                                  }))
                                }
                                className="w-full rounded border border-slate-300 px-2.5 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                              />
                              <div>
                                <label className="text-xs text-slate-500">
                                  Data de nascimento *
                                </label>
                                <input
                                  type="date"
                                  value={novoPacienteForm.data_nascimento}
                                  onChange={(e) =>
                                    setNovoPacienteForm((f) => ({
                                      ...f,
                                      data_nascimento: e.target.value,
                                    }))
                                  }
                                  className="w-full rounded border border-slate-300 px-2.5 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                                />
                              </div>
                              <input
                                type="tel"
                                placeholder="Telefone (opcional)"
                                value={novoPacienteForm.telefone}
                                onChange={(e) =>
                                  setNovoPacienteForm((f) => ({
                                    ...f,
                                    telefone: maskTelefone(e.target.value),
                                  }))
                                }
                                className="w-full rounded border border-slate-300 px-2.5 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                              />
                              <input
                                type="email"
                                placeholder="E-mail (opcional)"
                                value={novoPacienteForm.email}
                                onChange={(e) =>
                                  setNovoPacienteForm((f) => ({
                                    ...f,
                                    email: e.target.value,
                                  }))
                                }
                                className="w-full rounded border border-slate-300 px-2.5 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                              />
                              {erroCadastroPaciente && (
                                <p className="text-xs text-red-600">
                                  {erroCadastroPaciente}
                                </p>
                              )}
                              <div className="flex gap-2 pt-1">
                                <button
                                  type="button"
                                  onClick={() => setCadastrandoPaciente(false)}
                                  className="flex-1 py-1.5 rounded border border-slate-300 text-xs text-slate-600 hover:bg-slate-50 transition-colors"
                                >
                                  Voltar
                                </button>
                                <button
                                  type="button"
                                  onClick={handleCadastrarPaciente}
                                  disabled={salvandoPaciente}
                                  className="flex-1 py-1.5 rounded bg-blue-600 text-xs text-white font-medium hover:bg-blue-700 disabled:opacity-60 transition-colors"
                                >
                                  {salvandoPaciente
                                    ? "Salvando..."
                                    : "Cadastrar"}
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      )}
                  </>
                )}
              </div>

              {/* Data */}
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">
                  Data <span className="text-red-500">*</span>
                </label>
                <input
                  type="date"
                  value={formData.data_agendamento}
                  onChange={(e) =>
                    setFormData((f) => ({
                      ...f,
                      data_agendamento: e.target.value,
                    }))
                  }
                  required
                  className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              {/* Horário */}
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">
                  Horário <span className="text-red-500">*</span>
                </label>
                <input
                  type="time"
                  value={formData.hora_agendamento}
                  onChange={(e) =>
                    setFormData((f) => ({
                      ...f,
                      hora_agendamento: e.target.value,
                    }))
                  }
                  required
                  className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              {/* Tipo de Consulta */}
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">
                  Tipo de Consulta
                </label>
                <select
                  value={formData.tipo_consulta}
                  onChange={(e) =>
                    setFormData((f) => ({
                      ...f,
                      tipo_consulta: e.target.value,
                    }))
                  }
                  className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                >
                  {TIPOS_CONSULTA.map((tipo) => (
                    <option key={tipo} value={tipo}>
                      {tipo}
                    </option>
                  ))}
                </select>
              </div>

              {/* Mensagens */}
              {erroModal && (
                <div className="p-3 bg-red-50 text-red-700 rounded-lg text-sm">
                  {erroModal}
                </div>
              )}
              {sucessoMsg && (
                <div className="p-3 bg-green-50 text-green-700 rounded-lg text-sm">
                  {sucessoMsg}
                </div>
              )}

              {/* Ações */}
              <div className="flex justify-end gap-3 pt-1">
                <button
                  type="button"
                  onClick={fecharModal}
                  className="px-4 py-2 rounded-lg text-sm font-medium text-slate-600 border border-slate-300 hover:bg-slate-50 transition-colors"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={salvando}
                  className="px-4 py-2 rounded-lg text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-60 disabled:cursor-not-allowed transition-colors"
                >
                  {salvando ? "Salvando..." : "Agendar"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
