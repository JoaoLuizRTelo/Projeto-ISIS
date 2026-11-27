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
  motivo_cancelamento?: string | null;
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
const MESES_CURTOS = [
  "Jan",
  "Fev",
  "Mar",
  "Abr",
  "Mai",
  "Jun",
  "Jul",
  "Ago",
  "Set",
  "Out",
  "Nov",
  "Dez",
];

// Horários do calendário (7h às 20h)
const HORAS_CALENDARIO = Array.from({ length: 14 }, (_, i) => i + 7);
// Altura de uma faixa de hora, em px. A linha do "agora" se apoia nela.
const ALTURA_HORA = 64;
// No máximo 3 bandas por hora: abaixo disso o texto deixa de ser legível.
const MAX_BANDAS_HORA = 3;
const GAP_PILULA = 2;
const ALTURA_PILULA_MAX = 26;

// Reparte a faixa da hora em bandas iguais, de modo que a última sempre termine
// dentro do próprio horário — nunca invadindo o de baixo.
function layoutDaHora(total: number) {
  // Passando de 3, a última banda vira o marcador "+N".
  const visiveis = total <= MAX_BANDAS_HORA ? total : MAX_BANDAS_HORA - 1;
  const excedente = total - visiveis;
  const bandas = visiveis + (excedente > 0 ? 1 : 0);

  if (bandas === 0) {
    return { visiveis, excedente, altura: 0, passo: 0, compacto: false };
  }

  const disponivel = ALTURA_HORA - GAP_PILULA;
  const altura = Math.min(ALTURA_PILULA_MAX, disponivel / bandas - GAP_PILULA);

  return {
    visiveis,
    excedente,
    altura,
    passo: altura + GAP_PILULA,
    // Abaixo de 22px não cabe o ponto de status nem o texto no tamanho normal.
    compacto: altura < 22,
  };
}

// Paleta do calendário — porcelana e menta, derivada do vocabulário da clínica.
const COR = {
  fundo: "#FBFAF7", // porcelana: o chão da página
  superficie: "#FFFFFF", // esmalte: as lâminas que flutuam sobre o chão
  regua: "#EDEAE4", // única linha permitida: a régua das horas
  texto: "#2E3440", // grafite
  bruma: "#8A93A5", // rótulos e texto secundário
  menta: "#3E8E7E", // hoje, agora
  mentaClara: "#E6F2EE",
} as const;

type StatusTom = { bg: string; texto: string; ponto: string };

function getStatusColor(status: string): StatusTom {
  const map: Record<string, StatusTom> = {
    agendado: { bg: "#EEF0FB", texto: "#3B4A9E", ponto: "#5B6BC7" },
    confirmado: { bg: COR.mentaClara, texto: "#2C6B5D", ponto: COR.menta },
    cancelado: { bg: "#FBEEEE", texto: "#A05252", ponto: "#C47B7B" },
    realizado: { bg: "#F1F0EC", texto: "#7A7C78", ponto: "#A8AAA5" },
  };
  return map[status] ?? { bg: "#FBF3E6", texto: "#8A6524", ponto: "#C79A46" };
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

// Grade do mês: sempre semanas completas (domingo a sábado), incluindo os dias
// vizinhos que completam a primeira e a última linha.
function getMonthGrid(anchor: Date): Date[] {
  const primeiro = new Date(anchor.getFullYear(), anchor.getMonth(), 1);
  const inicio = getWeekStart(primeiro);
  const ultimo = new Date(anchor.getFullYear(), anchor.getMonth() + 1, 0);
  const fim = getWeekStart(ultimo);
  fim.setDate(fim.getDate() + 6);

  const dias: Date[] = [];
  const cursor = new Date(inicio);
  while (cursor <= fim) {
    dias.push(new Date(cursor));
    cursor.setDate(cursor.getDate() + 1);
  }
  return dias;
}

function addMonths(date: Date, delta: number): Date {
  // Fixa no dia 1 antes de somar para não escorregar de 31/mar para 01/mai.
  return new Date(date.getFullYear(), date.getMonth() + delta, 1);
}

function addDays(date: Date, delta: number): Date {
  const d = new Date(date);
  d.setDate(d.getDate() + delta);
  return d;
}

export default function AgendamentosPage() {
  const { usuario } = useAuthStore();

  // Estado do calendário — uma data-âncora governa as duas visões.
  const [viewMode, setViewMode] = useState<"semana" | "mes">("semana");
  const [anchorDate, setAnchorDate] = useState(() => new Date());
  const [seletorAberto, setSeletorAberto] = useState(false);
  const [anoSeletor, setAnoSeletor] = useState(() => new Date().getFullYear());
  const seletorRef = useRef<HTMLDivElement>(null);
  // Hora cuja lista completa está aberta (quando não cabe tudo na faixa)
  const [horaExpandida, setHoraExpandida] = useState<{
    dia: string;
    hora: number;
  } | null>(null);

  const weekDays = useMemo(
    () => getWeekDays(getWeekStart(anchorDate)),
    [anchorDate],
  );
  const monthDays = useMemo(() => getMonthGrid(anchorDate), [anchorDate]);

  // Dias efetivamente na tela — define o intervalo que buscamos na API.
  const visibleDays = viewMode === "semana" ? weekDays : monthDays;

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
    dentista_id: "",
  });
  const [dentistas, setDentistas] = useState<
    Array<{ id: number; nome: string }>
  >([]);
  const [catalogo, setCatalogo] = useState<
    Array<{ id: number; nome: string; valor_padrao: number }>
  >([]);
  const [procedimentosSelecionados, setProcedimentosSelecionados] = useState<
    number[]
  >([]);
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

  // Modal de cancelamento
  const [modalCancelamentoAberto, setModalCancelamentoAberto] = useState(false);
  const [motivoCancelamento, setMotivoCancelamento] = useState("");
  const [erroCancelamento, setErroCancelamento] = useState<string | null>(null);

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

  // Fecha o seletor de período ao clicar fora ou apertar Esc
  useEffect(() => {
    if (!seletorAberto) return;
    const onClique = (e: MouseEvent) => {
      if (
        seletorRef.current &&
        !seletorRef.current.contains(e.target as Node)
      ) {
        setSeletorAberto(false);
      }
    };
    const onTecla = (e: KeyboardEvent) => {
      if (e.key === "Escape") setSeletorAberto(false);
    };
    document.addEventListener("mousedown", onClique);
    document.addEventListener("keydown", onTecla);
    return () => {
      document.removeEventListener("mousedown", onClique);
      document.removeEventListener("keydown", onTecla);
    };
  }, [seletorAberto]);

  // O seletor sempre abre no ano que está na tela
  useEffect(() => {
    if (seletorAberto) setAnoSeletor(anchorDate.getFullYear());
  }, [seletorAberto, anchorDate]);

  // A lista da hora fecha com Esc ou ao clicar em qualquer outro lugar
  useEffect(() => {
    if (!horaExpandida) return;
    const fechar = () => setHoraExpandida(null);
    const onTecla = (e: KeyboardEvent) => {
      if (e.key === "Escape") fechar();
    };
    document.addEventListener("mousedown", fechar);
    document.addEventListener("keydown", onTecla);
    return () => {
      document.removeEventListener("mousedown", fechar);
      document.removeEventListener("keydown", onTecla);
    };
  }, [horaExpandida]);

  // Trocar de período/visão não deve deixar uma lista órfã aberta
  useEffect(() => {
    setHoraExpandida(null);
  }, [anchorDate, viewMode]);

  // Busca os agendamentos do intervalo visível (semana ou mês)
  const fetchAgendamentos = useCallback(async () => {
    setLoading(true);
    setErro(null);
    try {
      const dataInicio = formatDateISO(visibleDays[0]);
      const dataFim = formatDateISO(visibleDays[visibleDays.length - 1]);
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
  }, [visibleDays]);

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

  // Navegação — o passo acompanha a visão ativa.
  function irParaAnterior() {
    setAnchorDate((prev) =>
      viewMode === "semana" ? addDays(prev, -7) : addMonths(prev, -1),
    );
  }

  function irParaProximo() {
    setAnchorDate((prev) =>
      viewMode === "semana" ? addDays(prev, 7) : addMonths(prev, 1),
    );
  }

  function irParaHoje() {
    setAnchorDate(new Date());
  }

  // Salto direto para um mês/ano pelo seletor
  function irParaMesAno(mes: number, ano: number) {
    setAnchorDate(new Date(ano, mes, 1));
    setSeletorAberto(false);
  }

  // Clicar num dia no mês abre aquele dia na visão de semana
  function abrirSemanaDoDia(dia: Date) {
    setAnchorDate(dia);
    setViewMode("semana");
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
    // Dentro da hora, a ordem é a do relógio: 07:00 antes de 07:30.
    for (const horas of Object.values(map)) {
      for (const lista of Object.values(horas)) {
        lista.sort((a, b) =>
          (a.hora_agendamento || "").localeCompare(b.hora_agendamento || ""),
        );
      }
    }
    return map;
  }, [agendamentos]);

  // Agrupar por dia (visão de mês), já ordenado por horário
  const agendamentosPorDia = useMemo(() => {
    const map: Record<string, Agendamento[]> = {};
    for (const ag of agendamentos) {
      (map[ag.data_agendamento] ??= []).push(ag);
    }
    for (const lista of Object.values(map)) {
      lista.sort((a, b) =>
        (a.hora_agendamento || "").localeCompare(b.hora_agendamento || ""),
      );
    }
    return map;
  }, [agendamentos]);

  // Dia mais cheio do mês — referência para o tom de ocupação das células
  const picoOcupacao = useMemo(() => {
    let pico = 0;
    for (const lista of Object.values(agendamentosPorDia)) {
      const ativos = lista.filter((a) => a.status !== "cancelado").length;
      if (ativos > pico) pico = ativos;
    }
    return pico;
  }, [agendamentosPorDia]);

  function abrirModal(data?: string, hora?: number) {
    setFormData({
      data_agendamento: data || hoje(),
      hora_agendamento:
        hora !== undefined ? `${String(hora).padStart(2, "0")}:00` : "",
      tipo_consulta: "Consulta",
      dentista_id: "",
    });
    setProcedimentosSelecionados([]);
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

  function abrirModalCancelamento() {
    setMotivoCancelamento("");
    setErroCancelamento(null);
    setModalCancelamentoAberto(true);
  }

  function fecharModalCancelamento() {
    setModalCancelamentoAberto(false);
    setMotivoCancelamento("");
    setErroCancelamento(null);
  }

  async function handleCancelarAgendamento() {
    if (!agendamentoSelecionado) return;
    if (!motivoCancelamento.trim()) {
      setErroCancelamento("Informe o motivo do cancelamento.");
      return;
    }

    setAtualizandoStatus(true);
    try {
      await odontoledgerApi.agendamentos.cancelar(
        agendamentoSelecionado.id,
        motivoCancelamento.trim(),
      );
      fetchAgendamentos();
      setAgendamentoSelecionado(null);
      fecharModalCancelamento();
    } catch (err: unknown) {
      const axiosErr = err as {
        response?: { data?: { mensagem?: string; erro?: string } };
      };
      setErroCancelamento(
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

    // Antes o agendamento era sempre gravado no nome de quem estava logado —
    // uma secretária acabava registrada como dentista da consulta.
    const dentistaId = Number(formData.dentista_id) || usuario.id;

    setSalvando(true);
    setErroModal(null);
    try {
      const resp = await odontoledgerApi.agendamentos.criar({
        paciente_id: pacienteSelecionado.id,
        dentista_id: dentistaId,
        data_agendamento: formData.data_agendamento,
        hora_agendamento: formData.hora_agendamento,
        tipo_consulta: formData.tipo_consulta,
      });

      const novoId = resp.data?.agendamento?.id;
      if (novoId && procedimentosSelecionados.length > 0) {
        // Valor de cada item fica em branco: o backend usa o preço de tabela.
        await odontoledgerApi.procedimentos.definirDoAgendamento(
          novoId,
          procedimentosSelecionados.map((id) => ({ procedimento_id: id })),
        );
      }
      setProcedimentosSelecionados([]);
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

  // Dentistas e catálogo de procedimentos: listas estáveis, carregadas uma vez.
  useEffect(() => {
    odontoledgerApi.usuarios
      .listarDentistas()
      .then((r) => setDentistas(r.data.dentistas ?? []))
      .catch(() => setDentistas([]));
    odontoledgerApi.procedimentos
      .listar()
      .then((r) => setCatalogo(r.data.procedimentos ?? []))
      .catch(() => setCatalogo([]));
  }, []);

  // Relógio de baixa frequência: alimenta a linha do "agora"
  const [agora, setAgora] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setAgora(new Date()), 60_000);
    return () => clearInterval(t);
  }, []);

  const hojeDate = agora;

  // Rótulo do período visível
  const tituloPeriodo = useMemo(() => {
    if (viewMode === "mes") {
      return `${MESES[anchorDate.getMonth()]} ${anchorDate.getFullYear()}`;
    }
    const primeiroDia = weekDays[0];
    const ultimoDia = weekDays[6];
    if (primeiroDia.getMonth() === ultimoDia.getMonth()) {
      return `${MESES[primeiroDia.getMonth()]} ${primeiroDia.getFullYear()}`;
    }
    if (primeiroDia.getFullYear() === ultimoDia.getFullYear()) {
      return `${MESES[primeiroDia.getMonth()]}–${MESES[ultimoDia.getMonth()]} ${primeiroDia.getFullYear()}`;
    }
    return `${MESES_CURTOS[primeiroDia.getMonth()]} ${primeiroDia.getFullYear()} – ${MESES_CURTOS[ultimoDia.getMonth()]} ${ultimoDia.getFullYear()}`;
  }, [viewMode, anchorDate, weekDays]);

  // Posição da linha do "agora" dentro da grade de horas
  const offsetAgora = useMemo(() => {
    const h = agora.getHours() + agora.getMinutes() / 60;
    const primeira = HORAS_CALENDARIO[0];
    const ultima = HORAS_CALENDARIO[HORAS_CALENDARIO.length - 1] + 1;
    if (h < primeira || h > ultima) return null;
    return (h - primeira) * ALTURA_HORA;
  }, [agora]);

  const semanaContemHoje = useMemo(
    () => weekDays.some((d) => isSameDay(d, agora)),
    [weekDays, agora],
  );

  return (
    <div
      className="h-[calc(100dvh-3.5rem)] md:h-dvh flex flex-col"
      style={{ backgroundColor: COR.fundo, color: COR.texto }}
    >
      {/* ── Barra de comando ──────────────────────────────────────────── */}
      <div className="shrink-0 md:ml-16 px-4 md:px-6 pt-5 pb-4">
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
          {/* Período + navegação */}
          <div className="flex items-center gap-2">
            <div className="relative" ref={seletorRef}>
              <button
                onClick={() => setSeletorAberto((v) => !v)}
                aria-expanded={seletorAberto}
                aria-haspopup="dialog"
                className="group flex items-baseline gap-2 rounded-xl px-2 py-1 -ml-2 transition-colors hover:bg-black/[0.04] focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2"
                style={{ outlineColor: COR.menta }}
              >
                <h1 className="text-[26px] leading-none font-medium tracking-[-0.02em]">
                  {tituloPeriodo}
                </h1>
                <svg
                  className={`w-4 h-4 shrink-0 transition-transform ${seletorAberto ? "rotate-180" : ""}`}
                  style={{ color: COR.bruma }}
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M19 9l-7 7-7-7"
                  />
                </svg>
              </button>

              {/* Seletor de mês e ano */}
              {seletorAberto && (
                <div
                  role="dialog"
                  aria-label="Escolher mês e ano"
                  className="absolute left-0 top-full mt-2 z-40 w-[300px] rounded-2xl bg-white p-3 shadow-[0_2px_4px_rgba(46,52,64,0.04),0_16px_40px_-12px_rgba(46,52,64,0.22)] ring-1 ring-black/[0.06]"
                >
                  {/* Ano */}
                  <div className="flex items-center justify-between px-1 pb-2">
                    <button
                      onClick={() => setAnoSeletor((a) => a - 1)}
                      aria-label="Ano anterior"
                      className="w-8 h-8 rounded-lg grid place-items-center transition-colors hover:bg-black/[0.05]"
                      style={{ color: COR.bruma }}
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
                          d="M15 19l-7-7 7-7"
                        />
                      </svg>
                    </button>
                    <span className="text-base font-medium tabular-nums">
                      {anoSeletor}
                    </span>
                    <button
                      onClick={() => setAnoSeletor((a) => a + 1)}
                      aria-label="Próximo ano"
                      className="w-8 h-8 rounded-lg grid place-items-center transition-colors hover:bg-black/[0.05]"
                      style={{ color: COR.bruma }}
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
                          d="M9 5l7 7-7 7"
                        />
                      </svg>
                    </button>
                  </div>

                  {/* Meses */}
                  <div className="grid grid-cols-3 gap-1">
                    {MESES_CURTOS.map((m, i) => {
                      const atual =
                        i === anchorDate.getMonth() &&
                        anoSeletor === anchorDate.getFullYear();
                      const ehMesCorrente =
                        i === hojeDate.getMonth() &&
                        anoSeletor === hojeDate.getFullYear();
                      return (
                        <button
                          key={m}
                          onClick={() => irParaMesAno(i, anoSeletor)}
                          className="relative h-9 rounded-lg text-sm transition-colors"
                          style={
                            atual
                              ? { backgroundColor: COR.menta, color: "#fff" }
                              : { color: COR.texto }
                          }
                          onMouseEnter={(e) => {
                            if (!atual)
                              e.currentTarget.style.backgroundColor =
                                COR.mentaClara;
                          }}
                          onMouseLeave={(e) => {
                            if (!atual)
                              e.currentTarget.style.backgroundColor =
                                "transparent";
                          }}
                        >
                          {m}
                          {ehMesCorrente && !atual && (
                            <span
                              className="absolute bottom-1.5 left-1/2 -translate-x-1/2 w-1 h-1 rounded-full"
                              style={{ backgroundColor: COR.menta }}
                            />
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            <div className="flex items-center gap-0.5">
              <button
                onClick={irParaAnterior}
                aria-label={
                  viewMode === "semana" ? "Semana anterior" : "Mês anterior"
                }
                className="w-9 h-9 rounded-full grid place-items-center transition-colors hover:bg-black/[0.05]"
                style={{ color: COR.bruma }}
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
                    strokeWidth={1.8}
                    d="M15 19l-7-7 7-7"
                  />
                </svg>
              </button>
              <button
                onClick={irParaProximo}
                aria-label={
                  viewMode === "semana" ? "Próxima semana" : "Próximo mês"
                }
                className="w-9 h-9 rounded-full grid place-items-center transition-colors hover:bg-black/[0.05]"
                style={{ color: COR.bruma }}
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
                    strokeWidth={1.8}
                    d="M9 5l7 7-7 7"
                  />
                </svg>
              </button>
            </div>

            <button
              onClick={irParaHoje}
              className="px-3.5 h-9 text-sm rounded-full transition-colors hover:bg-black/[0.05]"
              style={{ color: COR.bruma }}
            >
              Hoje
            </button>

            {loading && (
              <span
                className="text-xs animate-pulse"
                style={{ color: COR.bruma }}
              >
                carregando…
              </span>
            )}
          </div>

          {/* Visão + ação */}
          <div className="flex items-center gap-3">
            <div
              role="group"
              aria-label="Modo de visualização"
              className="flex items-center gap-0.5 rounded-full p-1"
              style={{ backgroundColor: "#F0EEE9" }}
            >
              {(["semana", "mes"] as const).map((modo) => {
                const ativo = viewMode === modo;
                return (
                  <button
                    key={modo}
                    onClick={() => setViewMode(modo)}
                    aria-pressed={ativo}
                    className={`px-4 h-8 text-sm rounded-full transition-all ${
                      ativo ? "shadow-[0_1px_3px_rgba(46,52,64,0.12)]" : ""
                    }`}
                    style={{
                      backgroundColor: ativo ? COR.superficie : "transparent",
                      color: ativo ? COR.texto : COR.bruma,
                      fontWeight: ativo ? 500 : 400,
                    }}
                  >
                    {modo === "semana" ? "Semana" : "Mês"}
                  </button>
                );
              })}
            </div>

            <button
              onClick={() => abrirModal()}
              className="inline-flex items-center gap-2 rounded-full px-4 h-9 text-sm font-medium text-white transition-opacity hover:opacity-90"
              style={{ backgroundColor: "#4F46E5" }}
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
                  d="M12 5v14m7-7H5"
                />
              </svg>
              Novo agendamento
            </button>
          </div>
        </div>
      </div>

      {erro && (
        <div
          className="ml-22 mr-6 mb-3 rounded-xl px-4 py-2.5 text-sm"
          style={{ backgroundColor: "#FBEEEE", color: "#A05252" }}
        >
          {erro}
        </div>
      )}

      {/* ── Calendário ────────────────────────────────────────────────── */}
      <div className="flex-1 overflow-y-auto md:ml-16 px-4 md:px-6 pb-6">
        {/* Sem overflow-hidden: ele viraria o scrollport do cabeçalho sticky. */}
        <div
          className="rounded-2xl ring-1 ring-black/[0.05]"
          style={{
            backgroundColor: COR.superficie,
            boxShadow:
              "0 1px 2px rgba(46,52,64,0.03), 0 12px 32px -16px rgba(46,52,64,0.18)",
          }}
        >
          {viewMode === "semana" ? (
            <>
              {/* Cabeçalho dos dias */}
              <div
                className="sticky top-0 z-20 flex pt-4 pb-3"
                style={{ backgroundColor: COR.superficie }}
              >
                <div className="w-16 shrink-0" />
                <div className="flex-1 grid grid-cols-7 gap-1.5 pr-3">
                  {weekDays.map((dia, idx) => {
                    const isHoje = isSameDay(dia, hojeDate);
                    return (
                      <div key={idx} className="text-center">
                        <div
                          className="text-[11px] uppercase tracking-[0.16em]"
                          style={{ color: isHoje ? COR.menta : COR.bruma }}
                        >
                          {DIAS_SEMANA[idx]}
                        </div>
                        <div
                          className="mt-1.5 mx-auto w-9 h-9 grid place-items-center rounded-full text-[19px] tabular-nums transition-colors"
                          style={
                            isHoje
                              ? {
                                  backgroundColor: COR.menta,
                                  color: "#fff",
                                  fontWeight: 500,
                                }
                              : { color: COR.texto, fontWeight: 300 }
                          }
                        >
                          {dia.getDate()}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Grade de horas */}
              <div className="relative flex mt-2 pt-2">
                {/* Régua de horas */}
                <div className="w-16 shrink-0">
                  {HORAS_CALENDARIO.map((hora) => (
                    <div
                      key={hora}
                      style={{ height: ALTURA_HORA }}
                      className="relative"
                    >
                      <span
                        className="absolute right-3 -top-[7px] text-[11px] tabular-nums"
                        style={{ color: COR.bruma }}
                      >
                        {String(hora).padStart(2, "0")}:00
                      </span>
                    </div>
                  ))}
                </div>

                {/* Lanes dos dias */}
                <div className="flex-1 grid grid-cols-7 gap-1.5 pr-3 relative">
                  {/* Horizonte: as únicas réguas do calendário */}
                  <div
                    className="absolute inset-0 pointer-events-none"
                    aria-hidden="true"
                  >
                    {HORAS_CALENDARIO.map((hora, i) => (
                      <div
                        key={hora}
                        style={{
                          height: ALTURA_HORA,
                          borderTop:
                            i === 0 ? "none" : `1px solid ${COR.regua}`,
                        }}
                      />
                    ))}
                  </div>

                  {weekDays.map((dia, diaIdx) => {
                    const dataISO = formatDateISO(dia);
                    const isHoje = isSameDay(dia, hojeDate);

                    return (
                      <div
                        key={diaIdx}
                        className="relative rounded-xl"
                        style={{
                          backgroundColor: isHoje
                            ? "rgba(62,142,126,0.045)"
                            : "transparent",
                        }}
                      >
                        {HORAS_CALENDARIO.map((hora) => {
                          const agendamentosHora =
                            agendamentosPorDiaHora[dataISO]?.[hora] || [];

                          return (
                            <div
                              key={hora}
                              onClick={() => abrirModal(dataISO, hora)}
                              role="button"
                              tabIndex={0}
                              onKeyDown={(e) => {
                                if (e.key === "Enter" || e.key === " ") {
                                  e.preventDefault();
                                  abrirModal(dataISO, hora);
                                }
                              }}
                              aria-label={`Agendar ${dia.getDate()}/${dia.getMonth() + 1} às ${hora}:00`}
                              style={{ height: ALTURA_HORA }}
                              className="relative cursor-pointer transition-colors hover:bg-black/[0.02] focus:outline-none focus-visible:bg-black/[0.04] rounded-lg"
                            >
                              {(() => {
                                const faixa = layoutDaHora(
                                  agendamentosHora.length,
                                );
                                return (
                                  <>
                                    {agendamentosHora
                                      .slice(0, faixa.visiveis)
                                      .map((ag, agIdx) => {
                                        const tom = getStatusColor(ag.status);
                                        const cancelado =
                                          ag.status === "cancelado";
                                        return (
                                          <div
                                            key={ag.id}
                                            onClick={(e) => {
                                              e.stopPropagation();
                                              setAgendamentoSelecionado(ag);
                                            }}
                                            className={`absolute left-1 right-1 flex items-center rounded-lg cursor-pointer transition-transform hover:scale-[1.015] overflow-hidden ${
                                              faixa.compacto
                                                ? "gap-1 px-1.5"
                                                : "gap-1.5 px-2"
                                            }`}
                                            style={{
                                              top: `${GAP_PILULA + agIdx * faixa.passo}px`,
                                              height: `${faixa.altura}px`,
                                              backgroundColor: tom.bg,
                                              color: tom.texto,
                                            }}
                                            title={`${ag.paciente_nome} · ${ag.tipo_consulta} (${ag.status})`}
                                          >
                                            {!faixa.compacto && (
                                              <span
                                                className="w-1.5 h-1.5 rounded-full shrink-0"
                                                style={{
                                                  backgroundColor: tom.ponto,
                                                }}
                                              />
                                            )}
                                            <span
                                              className={`tabular-nums shrink-0 opacity-70 ${
                                                faixa.compacto
                                                  ? "text-[10px]"
                                                  : "text-[11px]"
                                              }`}
                                            >
                                              {horaFormatada(
                                                ag.hora_agendamento,
                                              )}
                                            </span>
                                            <span
                                              className={`truncate ${
                                                faixa.compacto
                                                  ? "text-[10.5px]"
                                                  : "text-[11.5px]"
                                              } ${cancelado ? "line-through opacity-60" : ""}`}
                                            >
                                              {ag.paciente_nome}
                                            </span>
                                          </div>
                                        );
                                      })}

                                    {faixa.excedente > 0 && (
                                      <button
                                        onMouseDown={(e) => e.stopPropagation()}
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          setHoraExpandida((atual) =>
                                            atual?.dia === dataISO &&
                                            atual.hora === hora
                                              ? null
                                              : { dia: dataISO, hora },
                                          );
                                        }}
                                        aria-expanded={
                                          horaExpandida?.dia === dataISO &&
                                          horaExpandida.hora === hora
                                        }
                                        className="absolute left-1 right-1 flex items-center justify-center rounded-lg text-[10.5px] transition-colors"
                                        style={{
                                          top: `${GAP_PILULA + faixa.visiveis * faixa.passo}px`,
                                          height: `${faixa.altura}px`,
                                          backgroundColor:
                                            "rgba(46,52,64,0.05)",
                                          color: COR.bruma,
                                        }}
                                      >
                                        mais {faixa.excedente}
                                      </button>
                                    )}
                                  </>
                                );
                              })()}

                              {/* Lista completa da hora, quando não cabe tudo */}
                              {horaExpandida?.dia === dataISO &&
                                horaExpandida.hora === hora && (
                                  <div
                                    onClick={(e) => e.stopPropagation()}
                                    onMouseDown={(e) => e.stopPropagation()}
                                    className="absolute left-0 right-0 top-full z-30 mt-1 rounded-xl p-1.5 min-w-[190px]"
                                    style={{
                                      backgroundColor: COR.superficie,
                                      boxShadow:
                                        "0 2px 4px rgba(46,52,64,0.04), 0 16px 40px -12px rgba(46,52,64,0.28)",
                                    }}
                                  >
                                    <div
                                      className="px-1.5 pb-1 text-[10px] uppercase tracking-[0.14em]"
                                      style={{ color: COR.bruma }}
                                    >
                                      {String(hora).padStart(2, "0")}:00 ·{" "}
                                      {agendamentosHora.length} agendamentos
                                    </div>
                                    <div className="space-y-0.5">
                                      {agendamentosHora.map((ag) => {
                                        const tom = getStatusColor(ag.status);
                                        const cancelado =
                                          ag.status === "cancelado";
                                        return (
                                          <div
                                            key={ag.id}
                                            onClick={(e) => {
                                              e.stopPropagation();
                                              setHoraExpandida(null);
                                              setAgendamentoSelecionado(ag);
                                            }}
                                            className="flex items-center gap-1.5 rounded-md px-2 py-1 cursor-pointer"
                                            style={{
                                              backgroundColor: tom.bg,
                                              color: tom.texto,
                                            }}
                                          >
                                            <span
                                              className="w-1.5 h-1.5 rounded-full shrink-0"
                                              style={{
                                                backgroundColor: tom.ponto,
                                              }}
                                            />
                                            <span className="text-[11px] tabular-nums shrink-0 opacity-70">
                                              {horaFormatada(
                                                ag.hora_agendamento,
                                              )}
                                            </span>
                                            <span
                                              className={`text-[11.5px] truncate ${cancelado ? "line-through opacity-60" : ""}`}
                                            >
                                              {ag.paciente_nome}
                                            </span>
                                          </div>
                                        );
                                      })}
                                    </div>
                                  </div>
                                )}
                            </div>
                          );
                        })}
                      </div>
                    );
                  })}

                  {/* Linha do agora */}
                  {semanaContemHoje && offsetAgora !== null && (
                    <div
                      className="absolute left-0 right-3 pointer-events-none z-10"
                      style={{ top: offsetAgora }}
                      aria-hidden="true"
                    >
                      <div
                        className="h-px w-full"
                        style={{ backgroundColor: COR.menta, opacity: 0.55 }}
                      />
                      <div
                        className="absolute -left-1 -top-[3px] w-[7px] h-[7px] rounded-full"
                        style={{ backgroundColor: COR.menta }}
                      />
                    </div>
                  )}
                </div>
              </div>
            </>
          ) : (
            <>
              {/* Cabeçalho do mês */}
              <div className="grid grid-cols-7 gap-1.5 px-3 pt-4 pb-2">
                {DIAS_SEMANA.map((d) => (
                  <div
                    key={d}
                    className="text-center text-[11px] uppercase tracking-[0.16em]"
                    style={{ color: COR.bruma }}
                  >
                    {d}
                  </div>
                ))}
              </div>

              {/* Grade do mês */}
              <div className="grid grid-cols-7 gap-1.5 px-3 pb-3">
                {monthDays.map((dia, idx) => {
                  const dataISO = formatDateISO(dia);
                  const lista = agendamentosPorDia[dataISO] ?? [];
                  const ativos = lista.filter(
                    (a) => a.status !== "cancelado",
                  ).length;
                  const doMes = dia.getMonth() === anchorDate.getMonth();
                  const isHoje = isSameDay(dia, hojeDate);

                  // Tom de ocupação: o dia escurece conforme enche.
                  const carga =
                    picoOcupacao > 0 ? Math.min(ativos / picoOcupacao, 1) : 0;
                  const tomFundo =
                    doMes && ativos > 0
                      ? `rgba(62,142,126,${(0.05 + carga * 0.15).toFixed(3)})`
                      : doMes
                        ? "rgba(46,52,64,0.015)"
                        : "transparent";

                  const visiveis = lista.slice(0, 3);
                  const resto = lista.length - visiveis.length;

                  return (
                    <div
                      key={idx}
                      onClick={() => abrirSemanaDoDia(dia)}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          abrirSemanaDoDia(dia);
                        }
                      }}
                      aria-label={`${dia.getDate()} de ${MESES[dia.getMonth()]}, ${ativos} agendamento${ativos === 1 ? "" : "s"}. Abrir semana.`}
                      className="min-h-[108px] rounded-xl p-1.5 cursor-pointer transition-shadow hover:shadow-[0_0_0_1.5px_rgba(62,142,126,0.35)] focus:outline-none focus-visible:shadow-[0_0_0_2px_rgba(62,142,126,0.6)]"
                      style={{ backgroundColor: tomFundo }}
                    >
                      <div className="px-0.5 mb-1">
                        <span
                          className="w-6 h-6 grid place-items-center rounded-full text-[13px] tabular-nums"
                          style={
                            isHoje
                              ? {
                                  backgroundColor: COR.menta,
                                  color: "#fff",
                                  fontWeight: 500,
                                }
                              : {
                                  color: doMes ? COR.texto : COR.bruma,
                                  opacity: doMes ? 1 : 0.45,
                                }
                          }
                        >
                          {dia.getDate()}
                        </span>
                      </div>

                      <div className="space-y-0.5">
                        {visiveis.map((ag) => {
                          const tom = getStatusColor(ag.status);
                          const cancelado = ag.status === "cancelado";
                          return (
                            <div
                              key={ag.id}
                              onClick={(e) => {
                                e.stopPropagation();
                                setAgendamentoSelecionado(ag);
                              }}
                              className="flex items-center gap-1 rounded-md px-1.5 py-[3px] overflow-hidden transition-transform hover:scale-[1.02]"
                              style={{
                                backgroundColor: tom.bg,
                                color: tom.texto,
                              }}
                              title={`${ag.paciente_nome} · ${ag.tipo_consulta} (${ag.status})`}
                            >
                              <span
                                className="w-1 h-1 rounded-full shrink-0"
                                style={{ backgroundColor: tom.ponto }}
                              />
                              <span className="text-[10px] tabular-nums shrink-0 opacity-70">
                                {horaFormatada(ag.hora_agendamento)}
                              </span>
                              <span
                                className={`text-[10.5px] truncate ${cancelado ? "line-through opacity-60" : ""}`}
                              >
                                {ag.paciente_nome}
                              </span>
                            </div>
                          );
                        })}
                        {resto > 0 && (
                          <div
                            className="px-1.5 text-[10px]"
                            style={{ color: COR.bruma }}
                          >
                            mais {resto}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}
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
                  className="capitalize font-medium rounded-full px-2 py-0.5"
                  style={{
                    backgroundColor: getStatusColor(
                      agendamentoSelecionado.status,
                    ).bg,
                    color: getStatusColor(agendamentoSelecionado.status).texto,
                  }}
                >
                  {agendamentoSelecionado.status}
                </span>
              </div>
              {agendamentoSelecionado.status === "cancelado" &&
                agendamentoSelecionado.motivo_cancelamento && (
                  <div className="text-sm text-slate-500 bg-slate-50 rounded-lg px-3 py-2">
                    <span className="font-medium text-slate-400">
                      Motivo do cancelamento:{" "}
                    </span>
                    {agendamentoSelecionado.motivo_cancelamento}
                  </div>
                )}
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
                      onClick={abrirModalCancelamento}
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

      {/* Modal de cancelamento do agendamento */}
      {modalCancelamentoAberto && agendamentoSelecionado && (
        <div className="fixed inset-0 z-70 flex items-center justify-center p-4">
          <div
            className="absolute inset-0 bg-black/40"
            onClick={fecharModalCancelamento}
          />
          <div className="relative bg-white rounded-xl shadow-xl w-full max-w-md p-6 z-10">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-semibold text-slate-800">
                Cancelar agendamento
              </h2>
              <button
                onClick={fecharModalCancelamento}
                className="text-slate-400 hover:text-slate-600 transition-colors"
              >
                ✕
              </button>
            </div>

            <label className="block text-sm font-medium text-slate-600 mb-1.5">
              Motivo do cancelamento
            </label>
            <textarea
              value={motivoCancelamento}
              onChange={(e) => setMotivoCancelamento(e.target.value)}
              rows={3}
              placeholder="Ex.: paciente solicitou remarcação"
              className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-red-400"
            />

            {erroCancelamento && (
              <p className="mt-2 text-sm text-red-600">{erroCancelamento}</p>
            )}

            <div className="flex gap-2 mt-5">
              <button
                onClick={fecharModalCancelamento}
                disabled={atualizandoStatus}
                className="flex-1 px-3 py-2 text-sm font-medium text-slate-600 bg-slate-50 hover:bg-slate-100 rounded-lg transition-colors disabled:opacity-50"
              >
                Voltar
              </button>
              <button
                onClick={handleCancelarAgendamento}
                disabled={atualizandoStatus}
                className="flex-1 px-3 py-2 text-sm font-medium text-white bg-red-600 hover:bg-red-700 rounded-lg transition-colors disabled:opacity-50"
              >
                {atualizandoStatus ? "Cancelando..." : "Confirmar cancelamento"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal de edição do agendamento */}
      {modalEdicaoAberto && agendamentoSelecionado && (
        <div className="fixed inset-0 z-60 flex items-center justify-center p-4">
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

              {/* Dentista responsável */}
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">
                  Dentista responsável
                </label>
                <select
                  value={formData.dentista_id}
                  onChange={(e) =>
                    setFormData((f) => ({ ...f, dentista_id: e.target.value }))
                  }
                  className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                >
                  <option value="">
                    {usuario ? `${usuario.nome} (você)` : "Selecione"}
                  </option>
                  {dentistas
                    .filter((d) => d.id !== usuario?.id)
                    .map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.nome}
                      </option>
                    ))}
                </select>
              </div>

              {/* Procedimentos da consulta — passo 4 da Fig. 3 do TCC */}
              {catalogo.length > 0 && (
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">
                    Procedimentos previstos
                    <span className="ml-1 font-normal text-slate-400">
                      (opcional)
                    </span>
                  </label>
                  <div className="max-h-40 overflow-y-auto rounded-lg border border-slate-300 divide-y divide-slate-100">
                    {catalogo.map((proc) => {
                      const marcado = procedimentosSelecionados.includes(
                        proc.id,
                      );
                      return (
                        <label
                          key={proc.id}
                          className="flex items-center gap-2 px-3 py-2 text-sm cursor-pointer hover:bg-slate-50"
                        >
                          <input
                            type="checkbox"
                            checked={marcado}
                            onChange={() =>
                              setProcedimentosSelecionados((atual) =>
                                marcado
                                  ? atual.filter((id) => id !== proc.id)
                                  : [...atual, proc.id],
                              )
                            }
                            className="rounded border-slate-300"
                          />
                          <span className="flex-1 text-slate-700">
                            {proc.nome}
                          </span>
                          <span className="text-xs text-slate-400">
                            {proc.valor_padrao.toLocaleString("pt-BR", {
                              style: "currency",
                              currency: "BRL",
                            })}
                          </span>
                        </label>
                      );
                    })}
                  </div>
                  {procedimentosSelecionados.length > 0 && (
                    <p className="mt-1 text-xs text-slate-500">
                      {procedimentosSelecionados.length} selecionado(s) ·
                      estimativa{" "}
                      {catalogo
                        .filter((p) => procedimentosSelecionados.includes(p.id))
                        .reduce((soma, p) => soma + Number(p.valor_padrao), 0)
                        .toLocaleString("pt-BR", {
                          style: "currency",
                          currency: "BRL",
                        })}
                    </p>
                  )}
                </div>
              )}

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
