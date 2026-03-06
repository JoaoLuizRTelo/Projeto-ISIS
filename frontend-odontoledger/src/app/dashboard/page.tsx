"use client";

import { useEffect, useState, useCallback } from "react";
import Link from "next/link";
import { useAuthStore } from "@/store/auth";
import { odontoledgerApi } from "@/lib/api";

const DEBITOS_REFRESH_INTERVAL = 10 * 60 * 1000;

interface DashboardData {
  total_devido: number;
  agendamentos_hoje: number;
  pacientes_ativos: number;
  receita_dia: number;
}

function formatCurrency(value: number) {
  return new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
  }).format(value);
}

function saudacao(nome: string) {
  const hora = new Date().getHours();
  const periodo = hora < 12 ? "Bom dia" : hora < 18 ? "Boa tarde" : "Boa noite";
  return `${periodo}, ${nome.split(" ")[0]}`;
}

function dataHoje() {
  return new Date().toLocaleDateString("pt-BR", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

// Ícones SVG inline
function IconCalendar() {
  return (
    <svg
      className="w-6 h-6"
      fill="none"
      stroke="currentColor"
      viewBox="0 0 24 24"
    >
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={1.8}
        d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z"
      />
    </svg>
  );
}

function IconUsers() {
  return (
    <svg
      className="w-6 h-6"
      fill="none"
      stroke="currentColor"
      viewBox="0 0 24 24"
    >
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={1.8}
        d="M17 20h5v-2a4 4 0 00-4-4h-1M9 20H4v-2a4 4 0 014-4h1m4-4a4 4 0 100-8 4 4 0 000 8z"
      />
    </svg>
  );
}

function IconTrendingUp() {
  return (
    <svg
      className="w-6 h-6"
      fill="none"
      stroke="currentColor"
      viewBox="0 0 24 24"
    >
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={1.8}
        d="M13 7h8m0 0v8m0-8l-8 8-4-4-6 6"
      />
    </svg>
  );
}

function IconAlertCircle() {
  return (
    <svg
      className="w-6 h-6"
      fill="none"
      stroke="currentColor"
      viewBox="0 0 24 24"
    >
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={1.8}
        d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
      />
    </svg>
  );
}

function IconRefresh({ spinning }: { spinning: boolean }) {
  return (
    <svg
      className={`w-4 h-4 ${spinning ? "animate-spin" : ""}`}
      fill="none"
      stroke="currentColor"
      viewBox="0 0 24 24"
    >
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={2}
        d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15"
      />
    </svg>
  );
}

function SkeletonCard() {
  return (
    <div className="rounded-2xl bg-white border border-slate-100 p-5 shadow-sm animate-pulse">
      <div className="flex items-center justify-between mb-4">
        <div className="h-3 w-28 bg-slate-200 rounded" />
        <div className="h-10 w-10 bg-slate-100 rounded-xl" />
      </div>
      <div className="h-8 w-24 bg-slate-200 rounded mb-2" />
      <div className="h-2 w-16 bg-slate-100 rounded" />
    </div>
  );
}

export default function DashboardPage() {
  const { token, usuario } = useAuthStore();
  const [loading, setLoading] = useState(false);
  const [loadingDebitos, setLoadingDebitos] = useState(false);
  const [data, setData] = useState<DashboardData>({
    total_devido: 0,
    agendamentos_hoje: 0,
    pacientes_ativos: 0,
    receita_dia: 0,
  });
  const [error, setError] = useState<string | null>(null);
  const [ultimaAtualizacao, setUltimaAtualizacao] = useState<Date | null>(null);

  const fetchTotalDevido = useCallback(async () => {
    if (!token) return;
    setLoadingDebitos(true);
    try {
      const resp = await odontoledgerApi.dashboard.indicadoresHoje();
      const indicador = resp.data?.indicador ?? resp.data ?? {};
      setData((prev) => ({
        ...prev,
        total_devido: indicador.total_devido ?? 0,
      }));
      setUltimaAtualizacao(new Date());
    } catch {
      // silently fail on background refresh
    } finally {
      setLoadingDebitos(false);
    }
  }, [token]);

  const fetchDashboardData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const resp = await odontoledgerApi.dashboard.indicadoresHoje();
      const indicador = resp.data?.indicador ?? resp.data ?? {};
      setData({
        total_devido: indicador.total_devido ?? 0,
        agendamentos_hoje: indicador.agendamentos_hoje ?? 0,
        pacientes_ativos:
          indicador.total_pacientes ?? indicador.pacientes_ativos ?? 0,
        receita_dia: indicador.receita_dia ?? 0,
      });
      setUltimaAtualizacao(new Date());
    } catch {
      setError("Não foi possível carregar os dados. Tente novamente.");
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    if (token) fetchDashboardData();
  }, [token]);

  useEffect(() => {
    if (!token) return;
    const interval = setInterval(fetchTotalDevido, DEBITOS_REFRESH_INTERVAL);
    return () => clearInterval(interval);
  }, [token, fetchTotalDevido]);

  const cards = [
    {
      label: "Agendamentos hoje",
      value: data.agendamentos_hoje.toString(),
      icon: <IconCalendar />,
      iconBg: "bg-blue-50",
      iconColor: "text-blue-500",
      accent: "from-blue-500 to-blue-400",
      href: "/agendamentos",
    },
    {
      label: "Pacientes ativos",
      value: data.pacientes_ativos.toString(),
      icon: <IconUsers />,
      iconBg: "bg-violet-50",
      iconColor: "text-violet-500",
      accent: "from-violet-500 to-violet-400",
      href: "/pacientes",
    },
    {
      label: "Receita do dia",
      value: formatCurrency(data.receita_dia),
      icon: <IconTrendingUp />,
      iconBg: "bg-emerald-50",
      iconColor: "text-emerald-500",
      accent: "from-emerald-500 to-emerald-400",
      href: null,
    },
    {
      label: "Total em débitos",
      value: loadingDebitos ? null : formatCurrency(data.total_devido),
      icon: <IconAlertCircle />,
      iconBg: "bg-red-50",
      iconColor: "text-red-500",
      accent: "from-red-500 to-rose-400",
      href: null,
      isDebito: true,
    },
  ];

  return (
    <div className="min-h-screen bg-slate-50">
      {/* Hero header */}
      <div className="bg-linear-to-br from-blue-600 via-blue-700 to-indigo-800 px-6 pt-8 pb-20">
        <div className="max-w-6xl mx-auto">
          <p className="text-blue-200 text-sm font-medium mb-1 capitalize">
            {dataHoje()}
          </p>
          <h1 className="text-3xl font-bold text-white tracking-tight">
            {usuario ? saudacao(usuario.nome) : "Dashboard"} 👋
          </h1>
          <p className="text-blue-200 text-sm mt-1">
            Aqui está o resumo de hoje da sua clínica.
          </p>
        </div>
      </div>

      {/* Cards sobrepostos ao header */}
      <div className="max-w-6xl mx-auto px-6 -mt-12">
        {error && (
          <div className="mb-4 flex items-center gap-2 p-3 bg-red-50 border border-red-200 text-red-700 rounded-xl text-sm">
            <IconAlertCircle />
            {error}
            <button
              onClick={fetchDashboardData}
              className="ml-auto underline text-red-600 hover:text-red-800"
            >
              Tentar novamente
            </button>
          </div>
        )}

        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {loading
            ? Array.from({ length: 4 }).map((_, i) => <SkeletonCard key={i} />)
            : cards.map((card) => (
                <div
                  key={card.label}
                  className="relative rounded-2xl bg-white border border-slate-100 shadow-sm overflow-hidden group"
                >
                  {/* Barra de cor no topo */}
                  <div className={`h-1 w-full bg-linear-to-r ${card.accent}`} />

                  <div className="p-5">
                    <div className="flex items-start justify-between mb-4">
                      <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide leading-tight">
                        {card.label}
                      </p>
                      <div
                        className={`${card.iconBg} ${card.iconColor} p-2 rounded-xl`}
                      >
                        {card.icon}
                      </div>
                    </div>

                    <p className="text-2xl font-bold text-slate-800 tabular-nums">
                      {card.value ?? (
                        <span className="text-base text-slate-400 font-normal">
                          Atualizando...
                        </span>
                      )}
                    </p>

                    {/* Rodapé do card */}
                    <div className="mt-3 flex items-center justify-between">
                      {card.href ? (
                        <Link
                          href={card.href}
                          className="text-xs text-blue-600 hover:text-blue-800 font-medium transition-colors"
                        >
                          Ver detalhes →
                        </Link>
                      ) : card.isDebito && ultimaAtualizacao ? (
                        <span className="text-xs text-slate-400">
                          Atualizado às{" "}
                          {ultimaAtualizacao.toLocaleTimeString("pt-BR", {
                            hour: "2-digit",
                            minute: "2-digit",
                          })}
                        </span>
                      ) : (
                        <span />
                      )}

                      {card.isDebito && (
                        <button
                          onClick={fetchTotalDevido}
                          disabled={loadingDebitos}
                          title="Atualizar agora"
                          className="text-slate-400 hover:text-red-500 disabled:opacity-40 transition-colors"
                        >
                          <IconRefresh spinning={loadingDebitos} />
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              ))}
        </div>

        {/* Atalhos rápidos */}
        <div className="mt-8 mb-8">
          <h2 className="text-sm font-semibold text-slate-500 uppercase tracking-wide mb-3">
            Ações rápidas
          </h2>
          <div className="grid gap-3 sm:grid-cols-3">
            <Link
              href="/agendamentos"
              className="flex items-center gap-3 rounded-xl bg-white border border-slate-100 shadow-sm px-4 py-3.5 hover:border-blue-300 hover:shadow-md transition-all group"
            >
              <span className="bg-blue-50 text-blue-500 p-2 rounded-lg group-hover:bg-blue-100 transition-colors">
                <IconCalendar />
              </span>
              <div>
                <p className="text-sm font-semibold text-slate-700">
                  Novo Agendamento
                </p>
                <p className="text-xs text-slate-400">Agendar consulta</p>
              </div>
              <svg
                className="ml-auto w-4 h-4 text-slate-300 group-hover:text-blue-400 transition-colors"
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
            </Link>

            <Link
              href="/pacientes/cadastro"
              className="flex items-center gap-3 rounded-xl bg-white border border-slate-100 shadow-sm px-4 py-3.5 hover:border-violet-300 hover:shadow-md transition-all group"
            >
              <span className="bg-violet-50 text-violet-500 p-2 rounded-lg group-hover:bg-violet-100 transition-colors">
                <IconUsers />
              </span>
              <div>
                <p className="text-sm font-semibold text-slate-700">
                  Cadastrar Paciente
                </p>
                <p className="text-xs text-slate-400">
                  Adicionar novo paciente
                </p>
              </div>
              <svg
                className="ml-auto w-4 h-4 text-slate-300 group-hover:text-violet-400 transition-colors"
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
            </Link>

            <Link
              href="/pacientes"
              className="flex items-center gap-3 rounded-xl bg-white border border-slate-100 shadow-sm px-4 py-3.5 hover:border-emerald-300 hover:shadow-md transition-all group"
            >
              <span className="bg-emerald-50 text-emerald-500 p-2 rounded-lg group-hover:bg-emerald-100 transition-colors">
                <IconTrendingUp />
              </span>
              <div>
                <p className="text-sm font-semibold text-slate-700">
                  Ver Pacientes
                </p>
                <p className="text-xs text-slate-400">Lista completa</p>
              </div>
              <svg
                className="ml-auto w-4 h-4 text-slate-300 group-hover:text-emerald-400 transition-colors"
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
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
