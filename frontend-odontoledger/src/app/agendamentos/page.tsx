"use client";

import { useEffect, useState, useCallback, useRef, useMemo } from "react";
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

const DIAS_SEMANA = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
const MESES = [
  "Janeiro",
  "Fevereiro",
  "Março",
  "Abril",
  "Maio",
  "Junho",
  "Julho",
  "Agosto",
  "Setembro",
  "Outubro",
  "Novembro",
  "Dezembro",
];

// Horários do calendário (7h às 20h)
const HORAS_CALENDARIO = Array.from({ length: 14 }, (_, i) => i + 7);

function getStatusColor(status: string) {
  const map: Record<string, { bg: string; border: string; text: string }> = {
    agendado: {
      bg: "bg-blue-100",
      border: "border-l-blue-500",
      text: "text-blue-800",
    },
    confirmado: {
      bg: "bg-green-100",
      border: "border-l-green-500",
      text: "text-green-800",
    },
    cancelado: {
      bg: "bg-red-100",
      border: "border-l-red-400",
      text: "text-red-700",
    },
    realizado: {
      bg: "bg-slate-100",
      border: "border-l-slate-400",
      text: "text-slate-600",
    },
  };
  return (
    map[status] ?? {
      bg: "bg-amber-100",
      border: "border-l-amber-500",
      text: "text-amber-800",
    }
  );
}

function horaFormatada(hora: string) {
  if (!hora) return "—";
  return hora.slice(0, 5);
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

// Retorna o domingo da semana de uma data
function getWeekStart(date: Date): Date {
  const d = new Date(date);
  const day = d.getDay();
  d.setDate(d.getDate() - day);
  d.setHours(0, 0, 0, 0);
  return d;
}

// Retorna array de 7 dias da semana (domingo a sábado)
function getWeekDays(weekStart: Date): Date[] {
  return Array.from({ length: 7 }, (_, i) => {
    const d = new Date(weekStart);
    d.setDate(weekStart.getDate() + i);
    return d;
  });
}

function formatDateISO(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function isSameDay(date1: Date, date2: Date): boolean {
  return (
    date1.getFullYear() === date2.getFullYear() &&
    date1.getMonth() === date2.getMonth() &&
    date1.getDate() === date2.getDate()
  );
}

export default function AgendamentosPage() {
  const { usuario } = useAuthStore();

  // Estado do calendário
  const [currentWeekStart, setCurrentWeekStart] = useState(() =>
    getWeekStart(new Date()),
  );
  const weekDays = useMemo(
    () => getWeekDays(currentWeekStart),
    [currentWeekStart],
  );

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

  // Modal de detalhes do agendamento
  const [agendamentoSelecionado, setAgendamentoSelecionado] =
    useState<Agendamento | null>(null);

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

  // Modal de edição
  const [modalEdicaoAberto, setModalEdicaoAberto] = useState(false);
  const [editFormData, setEditFormData] = useState({
    data_agendamento: "",
    hora_agendamento: "",
    tipo_consulta: "",
  });
  const [salvandoEdicao, setSalvandoEdicao] = useState(false);
  const [erroEdicao, setErroEdicao] = useState<string | null>(null);
  const [atualizandoStatus, setAtualizandoStatus] = useState(false);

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

  // Busca agendamentos da semana atual
  const fetchAgendamentos = useCallback(async () => {
    setLoading(true);
    setErro(null);
    try {
      const dataInicio = formatDateISO(weekDays[0]);
      const dataFim = formatDateISO(weekDays[6]);
      const resp = await odontoledgerApi.agendamentos.listar({
        data_inicio: dataInicio,
        data_fim: dataFim,
      });
      setAgendamentos(resp.data.agendamentos ?? []);
    } catch {
      setErro("Erro ao carregar agendamentos.");
    } finally {
      setLoading(false);
    }
  }, [weekDays]);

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

  // Navegar entre semanas
  function irParaSemanaAnterior() {
    setCurrentWeekStart((prev) => {
      const d = new Date(prev);
      d.setDate(d.getDate() - 7);
      return d;
    });
  }

  function irParaProximaSemana() {
    setCurrentWeekStart((prev) => {
      const d = new Date(prev);
      d.setDate(d.getDate() + 7);
      return d;
    });
  }

  function irParaHoje() {
    setCurrentWeekStart(getWeekStart(new Date()));
  }

  // Agrupar agendamentos por data e hora
  const agendamentosPorDiaHora = useMemo(() => {
    const map: Record<string, Record<number, Agendamento[]>> = {};
    for (const ag of agendamentos) {
      const data = ag.data_agendamento;
      if (!map[data]) map[data] = {};
      const hora = parseInt(ag.hora_agendamento?.split(":")[0] || "0", 10);
      if (!map[data][hora]) map[data][hora] = [];
      map[data][hora].push(ag);
    }
    return map;
  }, [agendamentos]);

  function abrirModal(data?: string, hora?: number) {
    setFormData({
      data_agendamento: data || hoje(),
      hora_agendamento:
        hora !== undefined ? `${String(hora).padStart(2, "0")}:00` : "",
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

  function abrirModalEdicao() {
    if (!agendamentoSelecionado) return;
    setEditFormData({
      data_agendamento: agendamentoSelecionado.data_agendamento,
      hora_agendamento: agendamentoSelecionado.hora_agendamento,
      tipo_consulta: agendamentoSelecionado.tipo_consulta,
    });
    setErroEdicao(null);
    setModalEdicaoAberto(true);
  }

  function fecharModalEdicao() {
    setModalEdicaoAberto(false);
  }

  async function handleSalvarEdicao(e: React.FormEvent) {
    e.preventDefault();
    if (!agendamentoSelecionado) return;

    setSalvandoEdicao(true);
    setErroEdicao(null);
    try {
      await odontoledgerApi.agendamentos.atualizar(agendamentoSelecionado.id, {
        data_agendamento: editFormData.data_agendamento,
        hora_agendamento: editFormData.hora_agendamento,
        tipo_consulta: editFormData.tipo_consulta,
      });
      fetchAgendamentos();
      setModalEdicaoAberto(false);
      setAgendamentoSelecionado(null);
    } catch (err: unknown) {
      const axiosErr = err as {
        response?: { data?: { mensagem?: string; erro?: string } };
      };
      setErroEdicao(
        axiosErr?.response?.data?.mensagem ||
          axiosErr?.response?.data?.erro ||
          "Erro ao atualizar agendamento.",
      );
    } finally {
      setSalvandoEdicao(false);
    }
  }

  async function handleCancelarAgendamento() {
    if (!agendamentoSelecionado) return;
    if (!confirm("Tem certeza que deseja cancelar este agendamento?")) return;

    setAtualizandoStatus(true);
    try {
      await odontoledgerApi.agendamentos.cancelar(agendamentoSelecionado.id);
      fetchAgendamentos();
      setAgendamentoSelecionado(null);
    } catch (err: unknown) {
      const axiosErr = err as {
        response?: { data?: { mensagem?: string; erro?: string } };
      };
      alert(
        axiosErr?.response?.data?.mensagem ||
          axiosErr?.response?.data?.erro ||
          "Erro ao cancelar agendamento.",
      );
    } finally {
      setAtualizandoStatus(false);
    }
  }

  async function handleConfirmarAgendamento() {
    if (!agendamentoSelecionado) return;

    setAtualizandoStatus(true);
    try {
      await odontoledgerApi.agendamentos.confirmar(agendamentoSelecionado.id);
      fetchAgendamentos();
      setAgendamentoSelecionado(null);
    } catch (err: unknown) {
      const axiosErr = err as {
        response?: { data?: { mensagem?: string; erro?: string } };
      };
      alert(
        axiosErr?.response?.data?.mensagem ||
          axiosErr?.response?.data?.erro ||
          "Erro ao confirmar agendamento.",
      );
    } finally {
      setAtualizandoStatus(false);
    }
  }

  async function handleRealizarAgendamento() {
    if (!agendamentoSelecionado) return;

    setAtualizandoStatus(true);
    try {
      await odontoledgerApi.agendamentos.realizar(agendamentoSelecionado.id);
      fetchAgendamentos();
      setAgendamentoSelecionado(null);
    } catch (err: unknown) {
      const axiosErr = err as {
        response?: { data?: { mensagem?: string; erro?: string } };
      };
      alert(
        axiosErr?.response?.data?.mensagem ||
          axiosErr?.response?.data?.erro ||
          "Erro ao marcar como realizado.",
      );
    } finally {
      setAtualizandoStatus(false);
    }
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

  // Título do mês/ano da semana atual
  const tituloMesAno = useMemo(() => {
    const primeiroDia = weekDays[0];
    const ultimoDia = weekDays[6];
    if (primeiroDia.getMonth() === ultimoDia.getMonth()) {
      return `${MESES[primeiroDia.getMonth()]} ${primeiroDia.getFullYear()}`;
    }
    if (primeiroDia.getFullYear() === ultimoDia.getFullYear()) {
      return `${MESES[primeiroDia.getMonth()]} - ${MESES[ultimoDia.getMonth()]} ${primeiroDia.getFullYear()}`;
    }
    return `${MESES[primeiroDia.getMonth()]} ${primeiroDia.getFullYear()} - ${MESES[ultimoDia.getMonth()]} ${ultimoDia.getFullYear()}`;
  }, [weekDays]);

  const hojeDate = new Date();

  return (
    <div className="h-[calc(100vh-64px)] flex flex-col bg-white">
      {/* Header do Calendário */}
      <div className="shrink-0 border-b border-slate-200 bg-white px-4 py-3 ml-16">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-4">
            {/* Navegação */}
            <div className="flex items-center gap-1">
              <button
                onClick={irParaSemanaAnterior}
                className="p-2 rounded-full hover:bg-slate-100 transition-colors"
                title="Semana anterior"
              >
                <svg
                  className="w-5 h-5 text-slate-600"
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M15 19l-7-7 7-7"
                  />
                </svg>
              </button>
              <button
                onClick={irParaProximaSemana}
                className="p-2 rounded-full hover:bg-slate-100 transition-colors"
                title="Próxima semana"
              >
                <svg
                  className="w-5 h-5 text-slate-600"
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M9 5l7 7-7 7"
                  />
                </svg>
              </button>
            </div>

            <button
              onClick={irParaHoje}
              className="px-4 py-1.5 text-sm font-medium text-slate-700 border border-slate-300 rounded-md hover:bg-slate-50 transition-colors"
            >
              Hoje
            </button>

            <h1 className="text-xl font-semibold text-slate-800">
              {tituloMesAno}
            </h1>
          </div>

          <div className="flex items-center gap-3">
            {loading && (
              <span className="text-sm text-slate-400">Carregando...</span>
            )}
            <button
              onClick={() => abrirModal()}
              className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 transition-colors shadow-sm"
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
                  d="M12 4v16m8-8H4"
                />
              </svg>
              Novo Agendamento
            </button>
          </div>
        </div>
      </div>

      {/* Erro */}
      {erro && (
        <div className="mx-4 mt-3 p-3 bg-red-100 text-red-700 rounded-lg text-sm">
          {erro}
        </div>
      )}

      {/* Calendário */}
      <div className="flex-1 overflow-hidden flex flex-col">
        {/* Área scrollável com cabeçalho sticky */}
        <div className="flex-1 overflow-y-auto ml-16">
          {/* Cabeçalho dos dias - sticky */}
          <div className="sticky top-0 z-10 flex border-b border-slate-200 bg-slate-50">
            {/* Espaço para coluna de horas */}
            <div className="w-15 shrink-0 border-r border-slate-200" />
            {/* Dias da semana */}
            <div className="flex-1 grid grid-cols-7">
              {weekDays.map((dia, idx) => {
                const isHoje = isSameDay(dia, hojeDate);
                return (
                  <div
                    key={idx}
                    className={`px-2 py-3 text-center border-r border-slate-200 last:border-r-0 ${
                      isHoje ? "bg-blue-50" : ""
                    }`}
                  >
                    <div
                      className={`text-xs font-medium uppercase tracking-wide ${
                        isHoje ? "text-blue-600" : "text-slate-500"
                      }`}
                    >
                      {DIAS_SEMANA[idx]}
                    </div>
                    <div
                      className={`mt-1 text-2xl font-light ${
                        isHoje
                          ? "w-10 h-10 mx-auto rounded-full bg-blue-600 text-white flex items-center justify-center"
                          : "text-slate-800"
                      }`}
                    >
                      {dia.getDate()}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Grid de horários */}
          <div className="flex">
            {/* Coluna de horas */}
            <div className="w-15 shrink-0 bg-[#a5bbcd4c]">
              {HORAS_CALENDARIO.map((hora) => (
                <div
                  key={hora}
                  className="h-16 border-r border-b border-slate-200 flex items-start justify-end pr-2"
                >
                  <span className="text-xs text-slate-400 mt-1">
                    {String(hora).padStart(2, "0")}:00
                  </span>
                </div>
              ))}
            </div>

            {/* Grade dos dias */}
            <div className="flex-1 grid grid-cols-7">
              {weekDays.map((dia, diaIdx) => {
                const dataISO = formatDateISO(dia);
                const isHoje = isSameDay(dia, hojeDate);

                return (
                  <div key={diaIdx} className="flex flex-col">
                    {HORAS_CALENDARIO.map((hora) => {
                      const agendamentosHora =
                        agendamentosPorDiaHora[dataISO]?.[hora] || [];

                      return (
                        <div
                          key={hora}
                          onClick={() => abrirModal(dataISO, hora)}
                          className={`h-16 border-r border-b border-slate-200 last:border-r-0 relative cursor-pointer transition-colors hover:bg-slate-50 ${
                            isHoje ? "bg-blue-50/30" : ""
                          }`}
                        >
                          {agendamentosHora.map((ag, agIdx) => {
                            const colors = getStatusColor(ag.status);
                            return (
                              <div
                                key={ag.id}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setAgendamentoSelecionado(ag);
                                }}
                                className={`absolute left-0.5 right-0.5 rounded px-1.5 py-0.5 text-xs cursor-pointer 
                                  border-l-2 ${colors.bg} ${colors.border} ${colors.text}
                                  hover:shadow-md transition-shadow overflow-hidden`}
                                style={{
                                  top: `${agIdx * 28 + 2}px`,
                                  maxHeight: "24px",
                                }}
                                title={`${ag.paciente_nome} - ${ag.tipo_consulta} (${ag.status})`}
                              >
                                <div className="truncate font-medium">
                                  {horaFormatada(ag.hora_agendamento)}{" "}
                                  {ag.paciente_nome}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      );
                    })}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* Modal de detalhes do agendamento */}
      {agendamentoSelecionado && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="absolute inset-0 bg-black/30"
            onClick={() => setAgendamentoSelecionado(null)}
          />
          <div className="relative bg-white rounded-xl shadow-xl w-full max-w-sm p-5 z-10">
            <div className="flex items-start justify-between mb-4">
              <div>
                <h3 className="text-lg font-semibold text-slate-800">
                  {agendamentoSelecionado.paciente_nome}
                </h3>
                <p className="text-sm text-slate-500">
                  {agendamentoSelecionado.tipo_consulta}
                </p>
              </div>
              <button
                onClick={() => setAgendamentoSelecionado(null)}
                className="text-slate-400 hover:text-slate-600"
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

            <div className="space-y-3 text-sm">
              <div className="flex items-center gap-3">
                <svg
                  className="w-5 h-5 text-slate-400"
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
                <span className="text-slate-700">
                  {new Date(
                    agendamentoSelecionado.data_agendamento + "T00:00:00",
                  ).toLocaleDateString("pt-BR", {
                    weekday: "long",
                    day: "numeric",
                    month: "long",
                    year: "numeric",
                  })}
                </span>
              </div>
              <div className="flex items-center gap-3">
                <svg
                  className="w-5 h-5 text-slate-400"
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={1.5}
                    d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z"
                  />
                </svg>
                <span className="text-slate-700">
                  {horaFormatada(agendamentoSelecionado.hora_agendamento)}
                </span>
              </div>
              <div className="flex items-center gap-3">
                <svg
                  className="w-5 h-5 text-slate-400"
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={1.5}
                    d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z"
                  />
                </svg>
                <span className="text-slate-700">
                  Dr(a). {agendamentoSelecionado.dentista_nome}
                </span>
              </div>
              <div className="flex items-center gap-3">
                <svg
                  className="w-5 h-5 text-slate-400"
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={1.5}
                    d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"
                  />
                </svg>
                <span
                  className={`capitalize font-medium ${getStatusColor(agendamentoSelecionado.status).text}`}
                >
                  {agendamentoSelecionado.status}
                </span>
              </div>
            </div>

            {/* Ações do agendamento */}
            <div className="mt-5 pt-4 border-t border-slate-100 space-y-3">
              {/* Botões de status */}
              <div className="flex flex-wrap gap-2">
                {agendamentoSelecionado.status === "agendado" && (
                  <button
                    onClick={handleConfirmarAgendamento}
                    disabled={atualizandoStatus}
                    className="flex-1 px-3 py-2 text-sm font-medium text-green-700 bg-green-50 hover:bg-green-100 rounded-lg transition-colors disabled:opacity-50"
                  >
                    Confirmar
                  </button>
                )}
                {(agendamentoSelecionado.status === "agendado" ||
                  agendamentoSelecionado.status === "confirmado") && (
                  <button
                    onClick={handleRealizarAgendamento}
                    disabled={atualizandoStatus}
                    className="flex-1 px-3 py-2 text-sm font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-lg transition-colors disabled:opacity-50"
                  >
                    Marcar Realizado
                  </button>
                )}
              </div>

              {/* Botões de ação */}
              <div className="flex gap-2">
                <button
                  onClick={abrirModalEdicao}
                  className="flex-1 px-3 py-2 text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors flex items-center justify-center gap-2"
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
                      d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z"
                    />
                  </svg>
                  Editar
                </button>
                {agendamentoSelecionado.status !== "cancelado" &&
                  agendamentoSelecionado.status !== "realizado" && (
                    <button
                      onClick={handleCancelarAgendamento}
                      disabled={atualizandoStatus}
                      className="flex-1 px-3 py-2 text-sm font-medium text-red-700 bg-red-50 hover:bg-red-100 rounded-lg transition-colors disabled:opacity-50 flex items-center justify-center gap-2"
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
                      Cancelar
                    </button>
                  )}
              </div>

              {/* Fechar */}
              <button
                onClick={() => setAgendamentoSelecionado(null)}
                className="w-full px-4 py-2 text-sm font-medium text-slate-500 hover:text-slate-700 hover:bg-slate-50 rounded-lg transition-colors"
              >
                Fechar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal de edição do agendamento */}
      {modalEdicaoAberto && agendamentoSelecionado && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-4">
          <div
            className="absolute inset-0 bg-black/40"
            onClick={fecharModalEdicao}
          />
          <div className="relative bg-white rounded-xl shadow-xl w-full max-w-md p-6 z-10">
            <div className="flex items-center justify-between mb-5">
              <h2 className="text-lg font-semibold text-slate-800">
                Editar Agendamento
              </h2>
              <button
                onClick={fecharModalEdicao}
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

            <form onSubmit={handleSalvarEdicao} className="space-y-4">
              {/* Paciente (apenas exibição) */}
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">
                  Paciente
                </label>
                <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm text-slate-600">
                  {agendamentoSelecionado.paciente_nome}
                </div>
              </div>

              {/* Data */}
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">
                  Data <span className="text-red-500">*</span>
                </label>
                <input
                  type="date"
                  value={editFormData.data_agendamento}
                  onChange={(e) =>
                    setEditFormData((f) => ({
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
                  value={editFormData.hora_agendamento}
                  onChange={(e) =>
                    setEditFormData((f) => ({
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
                  value={editFormData.tipo_consulta}
                  onChange={(e) =>
                    setEditFormData((f) => ({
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

              {/* Erro */}
              {erroEdicao && (
                <div className="p-3 bg-red-50 text-red-700 rounded-lg text-sm">
                  {erroEdicao}
                </div>
              )}

              {/* Ações */}
              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={fecharModalEdicao}
                  className="px-4 py-2 rounded-lg text-sm font-medium text-slate-600 border border-slate-300 hover:bg-slate-50 transition-colors"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={salvandoEdicao}
                  className="px-4 py-2 rounded-lg text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-60 disabled:cursor-not-allowed transition-colors"
                >
                  {salvandoEdicao ? "Salvando..." : "Salvar"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal de novo agendamento */}
      {modalAberto && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          {/* Overlay */}
          <div className="absolute inset-0 bg-black/40" onClick={fecharModal} />

          {/* Dialog */}
          <div className="relative bg-white rounded-xl shadow-xl w-full max-w-md p-6 z-10 max-h-[90vh] overflow-y-auto">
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
