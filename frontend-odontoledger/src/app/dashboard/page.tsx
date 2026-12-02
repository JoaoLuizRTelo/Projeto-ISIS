"use client";

import { useEffect, useState, useCallback } from "react";
import Link from "next/link";
import { useAuthStore } from "@/store/auth";
import { odontoledgerApi } from "@/lib/api";
import PainelIndicadores from "@/components/PainelIndicadores";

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
  });
}

function IconRefresh({ spinning }: { spinning: boolean }) {
  return (
    <svg
      className={`w-3.5 h-3.5 ${spinning ? "animate-spin" : ""}`}
      fill="none"
      stroke="currentColor"
      viewBox="0 0 24 24"
      aria-hidden="true"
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

// Bordas internas do painel de resumo: 1 coluna → 2 → 4.
const DIVISORIAS = [
  "",
  "border-t sm:border-t-0 sm:border-l",
  "border-t lg:border-t-0 lg:border-l",
  "border-t sm:border-l lg:border-t-0",
];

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

  const horaAtualizacao = ultimaAtualizacao?.toLocaleTimeString("pt-BR", {
    hour: "2-digit",
    minute: "2-digit",
  });

  const resumo = [
    {
      rotulo: "Agendamentos hoje",
      valor: data.agendamentos_hoje.toString(),
      rodape: (
        <Link href="/agendamentos" className="ol-link">
          Abrir agenda
        </Link>
      ),
    },
    {
      rotulo: "Recebido hoje",
      valor: formatCurrency(data.receita_dia),
      rodape: <span>Pagamentos, entradas e parcelas</span>,
    },
    {
      rotulo: "Em débitos",
      valor: loadingDebitos ? null : formatCurrency(data.total_devido),
      devido: true,
      rodape: (
        <span className="inline-flex items-center gap-2">
          {horaAtualizacao ? `Atualizado às ${horaAtualizacao}` : "—"}
          <button
            onClick={fetchTotalDevido}
            disabled={loadingDebitos}
            aria-label="Atualizar total em débitos"
            className="p-1 rounded-md text-slate-500 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-anil"
          >
            <IconRefresh spinning={loadingDebitos} />
          </button>
        </span>
      ),
    },
    {
      rotulo: "Pacientes",
      valor: data.pacientes_ativos.toString(),
      rodape: (
        <Link href="/pacientes" className="ol-link">
          Ver lista
        </Link>
      ),
    },
  ];

  return (
    <div className="ol-pagina md:pl-16">
      <div className="max-w-6xl mx-auto px-4 sm:px-8 py-6 space-y-6">
        <header className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-sm text-tinta-3 first-letter:uppercase">
              {dataHoje()}
            </p>
            <h1 className="mt-0.5 text-2xl font-bold text-slate-800">
              {usuario ? saudacao(usuario.nome) : "Início"}
            </h1>
          </div>
          <nav aria-label="Atalhos" className="flex flex-wrap gap-2">
            <Link href="/agendamentos" className="ol-botao-primario">
              Novo agendamento
            </Link>
            <Link href="/pacientes/cadastro" className="ol-botao">
              Cadastrar paciente
            </Link>
          </nav>
        </header>

        {error && (
          <div
            role="alert"
            className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 flex items-center gap-4"
          >
            {error}
            <button onClick={fetchDashboardData} className="ol-link ml-auto">
              Tentar novamente
            </button>
          </div>
        )}

        <section
          aria-label="Resumo de hoje"
          className="ol-cartao grid sm:grid-cols-2 lg:grid-cols-4"
        >
          {resumo.map((item, i) => (
            <div
              key={item.rotulo}
              className={`p-5 border-linha ${DIVISORIAS[i]}`}
            >
              <p className="text-xs font-semibold uppercase tracking-wide text-tinta-3">
                {item.rotulo}
              </p>
              <div className="mt-3 min-h-10 flex items-center">
                {loading || item.valor === null ? (
                  <span className="block h-8 w-28 rounded-md bg-slate-100 animate-pulse" />
                ) : item.devido ? (
                  <span className="ol-num text-2xl font-bold text-deve">
                    {item.valor}
                  </span>
                ) : (
                  <span className="ol-num text-2xl font-bold text-slate-800">
                    {item.valor}
                  </span>
                )}
              </div>
              <div className="mt-3 text-xs text-tinta-3">{item.rodape}</div>
            </div>
          ))}
        </section>

        <PainelIndicadores />
      </div>
    </div>
  );
}
