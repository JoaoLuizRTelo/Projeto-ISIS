"use client";

import { useEffect, useState, useCallback } from "react";
import Link from "next/link";
import { useAuthStore } from "@/store/auth";
import { odontoledgerApi } from "@/lib/api";

const DEBITOS_REFRESH_INTERVAL = 10 * 60 * 1000;

const BAR_CHART_HEIGHT = 152;
const BAR_DATA = [
  { label: "Semana 1", prev: 0.6, rec: 0.45 },
  { label: "Semana 2", prev: 0.8, rec: 0.7 },
  { label: "Semana 3", prev: 0.95, rec: 0.85 },
  { label: "Semana 4", prev: 0.5, rec: 0.2 },
];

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

function IconCalendar({ className = "w-6 h-6" }: { className?: string }) {
  return (
    <svg
      className={className}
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

function IconUsers({ className = "w-6 h-6" }: { className?: string }) {
  return (
    <svg
      className={className}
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

function IconTrendingUp({ className = "w-6 h-6" }: { className?: string }) {
  return (
    <svg
      className={className}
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

function IconAlertCircle({ className = "w-6 h-6" }: { className?: string }) {
  return (
    <svg
      className={className}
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

function IconBell({ className = "w-5 h-5" }: { className?: string }) {
  return (
    <svg
      className={className}
      fill="none"
      stroke="currentColor"
      viewBox="0 0 24 24"
    >
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={1.8}
        d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9"
      />
    </svg>
  );
}

function IconSearch({ className = "w-5 h-5" }: { className?: string }) {
  return (
    <svg
      className={className}
      fill="none"
      stroke="currentColor"
      viewBox="0 0 24 24"
    >
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={1.8}
        d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"
      />
    </svg>
  );
}

function IconWarning({ className = "w-5 h-5" }: { className?: string }) {
  return (
    <svg
      className={className}
      fill="none"
      stroke="currentColor"
      viewBox="0 0 24 24"
    >
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={1.8}
        d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"
      />
    </svg>
  );
}

function IconClock({ className = "w-5 h-5" }: { className?: string }) {
  return (
    <svg
      className={className}
      fill="none"
      stroke="currentColor"
      viewBox="0 0 24 24"
    >
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={1.8}
        d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z"
      />
    </svg>
  );
}

function ChevronRight() {
  return (
    <svg
      className="ml-auto w-4 h-4 text-slate-300 group-hover:text-slate-500 transition-colors"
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
  );
}

function SkeletonCard() {
  return (
    <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm animate-pulse">
      <div className="flex justify-between items-start mb-4">
        <div className="h-10 w-10 bg-slate-200 rounded-lg" />
        <div className="h-6 w-16 bg-slate-100 rounded-full" />
      </div>
      <div className="h-3 w-28 bg-slate-200 rounded mb-3" />
      <div className="h-8 w-24 bg-slate-300 rounded" />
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

  return (
    <div className="min-h-screen bg-[#f5f7f8]">
      <div className="max-w-7xl mx-auto px-6 py-8">
        {/* ── Page header ── */}
        <header className="mb-8 flex flex-col sm:flex-row sm:justify-between sm:items-end gap-4">
          <div>
            <h2 className="text-3xl font-black tracking-tight text-slate-900">
              Dashboard Principal
            </h2>
            <p className="text-slate-500 mt-1 capitalize">
              {usuario ? saudacao(usuario.nome) : "Bem-vindo"} — {dataHoje()}
            </p>
          </div>
          <Link
            href="/agendamentos"
            className="inline-flex items-center gap-2 bg-[#007ab8] text-white px-4 py-2.5 rounded-lg font-medium text-sm hover:bg-[#006a9e] transition-colors whitespace-nowrap self-start sm:self-auto"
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
                d="M12 4v16m8-8H4"
              />
            </svg>
            Novo Agendamento
          </Link>
        </header>

        {/* ── Error banner ── */}
        {error && (
          <div className="mb-6 flex items-center gap-2 p-3 bg-red-50 border border-red-200 text-red-700 rounded-xl text-sm">
            <IconAlertCircle className="w-5 h-5 shrink-0" />
            {error}
            <button
              onClick={fetchDashboardData}
              className="ml-auto underline text-red-600 hover:text-red-800"
            >
              Tentar novamente
            </button>
          </div>
        )}

        {/* ── Main 12-column grid ── */}
        <div className="grid grid-cols-12 gap-6">
          {/* ── Left column (8 cols): stat cards + chart ── */}
          <section className="col-span-12 lg:col-span-8 space-y-6">
            {/* Stat cards — 3 across */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              {loading ? (
                Array.from({ length: 3 }).map((_, i) => (
                  <SkeletonCard key={i} />
                ))
              ) : (
                <>
                  {/* Agendamentos hoje */}
                  <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm">
                    <div className="flex justify-between items-start mb-4">
                      <span className="text-[#007ab8] bg-[#007ab8]/10 p-2 rounded-lg">
                        <IconCalendar />
                      </span>
                      <span className="text-emerald-600 text-xs font-bold bg-emerald-500/10 px-2 py-1 rounded-full">
                        Hoje
                      </span>
                    </div>
                    <p className="text-slate-500 text-sm font-medium">
                      Agendamentos Hoje
                    </p>
                    <p className="text-3xl font-bold mt-1">
                      {data.agendamentos_hoje}
                    </p>
                    <Link
                      href="/agendamentos"
                      className="mt-2 inline-block text-xs text-[#007ab8] hover:underline font-medium"
                    >
                      Ver agenda →
                    </Link>
                  </div>

                  {/* Pacientes ativos */}
                  <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm">
                    <div className="flex justify-between items-start mb-4">
                      <span className="text-[#007ab8] bg-[#007ab8]/10 p-2 rounded-lg">
                        <IconUsers />
                      </span>
                      <span className="text-emerald-600 text-xs font-bold bg-emerald-500/10 px-2 py-1 rounded-full">
                        Ativos
                      </span>
                    </div>
                    <p className="text-slate-500 text-sm font-medium">
                      Pacientes Ativos
                    </p>
                    <p className="text-3xl font-bold mt-1">
                      {data.pacientes_ativos}
                    </p>
                    <Link
                      href="/pacientes"
                      className="mt-2 inline-block text-xs text-[#007ab8] hover:underline font-medium"
                    >
                      Ver pacientes →
                    </Link>
                  </div>

                  {/* Total em débito */}
                  <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm">
                    <div className="flex justify-between items-start mb-4">
                      <span className="text-rose-500 bg-rose-500/10 p-2 rounded-lg">
                        <IconAlertCircle />
                      </span>
                      <span className="text-rose-500 text-xs font-bold bg-rose-500/10 px-2 py-1 rounded-full">
                        Pendente
                      </span>
                    </div>
                    <p className="text-slate-500 text-sm font-medium">
                      Total em Débito
                    </p>
                    <div className="flex items-baseline justify-between mt-1">
                      <p className="text-2xl font-bold text-rose-600">
                        {loadingDebitos ? (
                          <span className="text-base text-slate-400 font-normal animate-pulse">
                            Atualizando...
                          </span>
                        ) : (
                          formatCurrency(data.total_devido)
                        )}
                      </p>
                      <button
                        onClick={fetchTotalDevido}
                        disabled={loadingDebitos}
                        title="Atualizar agora"
                        className="text-slate-400 hover:text-rose-500 disabled:opacity-40 transition-colors ml-2"
                      >
                        <IconRefresh spinning={loadingDebitos} />
                      </button>
                    </div>
                    {ultimaAtualizacao && (
                      <p className="mt-1 text-xs text-slate-400">
                        Atualizado às{" "}
                        {ultimaAtualizacao.toLocaleTimeString("pt-BR", {
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </p>
                    )}
                  </div>
                </>
              )}
            </div>

            {/* Financial chart */}
            <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm">
              <div className="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-2 mb-6">
                <div>
                  <h3 className="font-bold text-lg text-slate-900">
                    Previsão Mensal vs. Recebido
                  </h3>
                  {!loading && (
                    <p className="text-sm text-slate-500 mt-0.5">
                      Receita do dia:{" "}
                      <span className="font-semibold text-emerald-600">
                        {formatCurrency(data.receita_dia)}
                      </span>
                    </p>
                  )}
                </div>
                <div className="flex gap-4 text-xs font-medium shrink-0">
                  <div className="flex items-center gap-1.5">
                    <span className="w-3 h-3 rounded-sm bg-[#007ab8]/30" />
                    <span className="text-slate-500">Previsão</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="w-3 h-3 rounded-sm bg-[#007ab8]" />
                    <span className="text-slate-500">Recebido</span>
                  </div>
                </div>
              </div>

              {/* Bar chart — static decorative data */}
              <div
                className="flex items-end justify-between gap-4 px-2"
                style={{ height: `${BAR_CHART_HEIGHT + 24}px` }}
              >
                {BAR_DATA.map(({ label, prev, rec }) => (
                  <div
                    key={label}
                    className="flex-1 flex flex-col items-center gap-2"
                  >
                    <div
                      className="w-full flex items-end gap-1"
                      style={{ height: `${BAR_CHART_HEIGHT}px` }}
                    >
                      <div
                        className="w-1/2 rounded-t"
                        style={{
                          height: `${prev * BAR_CHART_HEIGHT}px`,
                          background: "rgba(0,122,184,0.25)",
                        }}
                      />
                      <div
                        className="w-1/2 rounded-t"
                        style={{
                          height: `${rec * BAR_CHART_HEIGHT}px`,
                          background: "#007ab8",
                        }}
                      />
                    </div>
                    <span className="text-[10px] text-slate-400 font-medium">
                      {label}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </section>

          {/* ── Right column (4 cols): shortcuts + notifications ── */}
          <section className="col-span-12 lg:col-span-4 space-y-6">
            {/* Quick shortcuts */}
            <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm">
              <h3 className="font-bold mb-4 text-xs uppercase tracking-wider text-slate-400">
                Atalhos Rápidos
              </h3>
              <div className="space-y-3">
                <Link
                  href="/agendamentos"
                  className="flex items-center gap-3 w-full p-3 rounded-lg border border-slate-100 hover:bg-slate-50 transition-colors group"
                >
                  <span className="text-[#007ab8]">
                    <IconCalendar className="w-5 h-5" />
                  </span>
                  <span className="text-sm font-medium text-slate-700">
                    Novo Agendamento
                  </span>
                  <ChevronRight />
                </Link>
                <Link
                  href="/pacientes/cadastro"
                  className="flex items-center gap-3 w-full p-3 rounded-lg border border-slate-100 hover:bg-slate-50 transition-colors group"
                >
                  <span className="text-rose-500">
                    <IconUsers className="w-5 h-5" />
                  </span>
                  <span className="text-sm font-medium text-slate-700">
                    Cadastrar Paciente
                  </span>
                  <ChevronRight />
                </Link>
                <Link
                  href="/pacientes"
                  className="flex items-center gap-3 w-full p-3 rounded-lg border border-slate-100 hover:bg-slate-50 transition-colors group"
                >
                  <span className="text-amber-500">
                    <IconSearch className="w-5 h-5" />
                  </span>
                  <span className="text-sm font-medium text-slate-700">
                    Buscar Paciente
                  </span>
                  <ChevronRight />
                </Link>
              </div>
            </div>

            {/* Alerts & notifications */}
            <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm">
              <div className="flex justify-between items-center mb-4">
                <h3 className="font-bold text-xs uppercase tracking-wider text-slate-400">
                  Alertas e Avisos
                </h3>
                <span className="bg-rose-500 text-white text-[10px] px-1.5 py-0.5 rounded-full font-bold">
                  3
                </span>
              </div>
              <div className="space-y-4">
                <div className="flex gap-3 items-start pb-4 border-b border-slate-100">
                  <span className="text-rose-500 mt-0.5 shrink-0">
                    <IconWarning />
                  </span>
                  <div>
                    <p className="text-sm font-semibold text-slate-800">
                      Cobrança Vencida
                    </p>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Total em débito:{" "}
                      <span className="font-medium text-rose-600">
                        {formatCurrency(data.total_devido)}
                      </span>
                    </p>
                  </div>
                </div>
                <div className="flex gap-3 items-start pb-4 border-b border-slate-100">
                  <span className="text-[#007ab8] mt-0.5 shrink-0">
                    <IconBell />
                  </span>
                  <div>
                    <p className="text-sm font-semibold text-slate-800">
                      Lembrete de Consulta
                    </p>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Confirmar consultas de amanhã (08h – 12h)
                    </p>
                  </div>
                </div>
                <div className="flex gap-3 items-start">
                  <span className="text-amber-500 mt-0.5 shrink-0">
                    <IconClock />
                  </span>
                  <div>
                    <p className="text-sm font-semibold text-slate-800">
                      Agendamentos Pendentes
                    </p>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {data.agendamentos_hoje} consulta
                      {data.agendamentos_hoje !== 1 ? "s" : ""} para hoje
                    </p>
                  </div>
                </div>
              </div>
              <Link
                href="/agendamentos"
                className="w-full mt-4 block text-center text-xs text-[#007ab8] font-bold hover:underline"
              >
                Ver todos os agendamentos
              </Link>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
