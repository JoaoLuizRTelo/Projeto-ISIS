"use client";

import { useEffect, useState, useCallback } from "react";
import { useRouter } from "next/navigation";
import { useAuthStore } from "@/store/auth";
import { odontoledgerApi } from "@/lib/api";

const DEBITOS_REFRESH_INTERVAL = 10 * 60 * 1000; // 10 minutos em ms

interface DashboardData {
  total_devido: number;
  agendamentos_hoje: number;
  pacientes_ativos: number;
  receita_dia: number;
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
  const [ultimaAtualizacaoDebitos, setUltimaAtualizacaoDebitos] =
    useState<Date | null>(null);

  // Busca apenas o total em débitos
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
      setUltimaAtualizacaoDebitos(new Date());
    } catch (err) {
      console.error("Erro ao atualizar total em débitos:", err);
    } finally {
      setLoadingDebitos(false);
    }
  }, [token]);

  // Busca dados do dashboard quando autenticado
  useEffect(() => {
    if (token) {
      fetchDashboardData();
    }
  }, [token]);

  // Atualiza total em débitos a cada 10 minutos
  useEffect(() => {
    if (!token) return;
    const interval = setInterval(fetchTotalDevido, DEBITOS_REFRESH_INTERVAL);
    return () => clearInterval(interval);
  }, [token, fetchTotalDevido]);

  const fetchDashboardData = async () => {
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
      setUltimaAtualizacaoDebitos(new Date());
    } catch (err: any) {
      console.error("Erro ao buscar dashboard:", err);
      setError("Erro ao carregar dados do dashboard");
      // Usa valores padrão mesmo se der erro
      setData({
        total_devido: 0,
        agendamentos_hoje: 0,
        pacientes_ativos: 0,
        receita_dia: 0,
      });
    } finally {
      setLoading(false);
    }
  };

  // Formatar como moeda
  const formatCurrency = (value: number) => {
    return new Intl.NumberFormat("pt-BR", {
      style: "currency",
      currency: "BRL",
    }).format(value);
  };

  return (
    <div className="min-h-screen bg-slate-50 p-6">
      <header className="mb-6 flex items-center justify-between">
        <h1 className="text-2xl font-bold">Dashboard</h1>
        <span className="text-sm text-slate-600">
          Logado como: {usuario?.nome ?? "Usuário"}
        </span>
      </header>

      {error && (
        <div className="mb-4 p-3 bg-red-100 text-red-700 rounded-lg text-sm">
          {error}
        </div>
      )}

      {loading ? (
        <p className="text-slate-500">Carregando dados...</p>
      ) : (
        <div className="grid gap-4 md:grid-cols-4">
          {/* Agendamentos de hoje */}
          <div className="rounded-xl bg-white shadow p-4">
            <p className="text-sm text-slate-500">Agendamentos de hoje</p>
            <p className="text-2xl font-semibold text-blue-600">
              {data.agendamentos_hoje}
            </p>
          </div>

          {/* Pacientes ativos */}
          <div className="rounded-xl bg-white shadow p-4">
            <p className="text-sm text-slate-500">Pacientes ativos</p>
            <p className="text-2xl font-semibold text-green-600">
              {data.pacientes_ativos}
            </p>
          </div>

          {/* Receita do dia */}
          <div className="rounded-xl bg-white shadow p-4">
            <p className="text-sm text-slate-500">Receita do dia</p>
            <p className="text-2xl font-semibold text-emerald-600">
              {formatCurrency(data.receita_dia)}
            </p>
          </div>

          {/* Total em débitos */}
          <div className="rounded-xl bg-white shadow p-4 border-l-4 border-red-500">
            <div className="flex items-center justify-between">
              <p className="text-sm text-slate-500">Total em débitos</p>
              <button
                onClick={fetchTotalDevido}
                disabled={loadingDebitos}
                title="Atualizar agora"
                className="text-slate-400 hover:text-red-500 transition-colors disabled:opacity-40 text-xs"
              >
                {loadingDebitos ? "↻" : "⟳"}
              </button>
            </div>
            <p className="text-2xl font-semibold text-red-600">
              {loadingDebitos ? (
                <span className="text-base text-slate-400">Atualizando...</span>
              ) : (
                formatCurrency(data.total_devido)
              )}
            </p>
            {ultimaAtualizacaoDebitos && (
              <p className="text-xs text-slate-400 mt-1">
                Atualizado às{" "}
                {ultimaAtualizacaoDebitos.toLocaleTimeString("pt-BR", {
                  hour: "2-digit",
                  minute: "2-digit",
                })}
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
