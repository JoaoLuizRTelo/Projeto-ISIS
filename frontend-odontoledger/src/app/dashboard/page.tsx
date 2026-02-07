'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAuthStore } from '@/store/auth';
import { odontoledgerApi } from '@/lib/api';

interface DashboardData {
  total_devido: number;
  agendamentos_hoje: number;
  pacientes_ativos: number;
  receita_dia: number;
}

export default function DashboardPage() {
  const router = useRouter();
  const { token, usuario, login } = useAuthStore();
  const [checking, setChecking] = useState(true);
  const [loading, setLoading] = useState(false);
  const [data, setData] = useState<DashboardData>({
    total_devido: 0,
    agendamentos_hoje: 0,
    pacientes_ativos: 0,
    receita_dia: 0,
  });
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    // Verifica autenticação
    if (!token && typeof window !== 'undefined') {
      const storedToken = localStorage.getItem('token');
      const storedUser = localStorage.getItem('usuario');

      if (storedToken && storedUser) {
        try {
          const parsedUser = JSON.parse(storedUser);
          login(storedToken, parsedUser);
          setChecking(false);
          return;
        } catch {
          localStorage.removeItem('token');
          localStorage.removeItem('usuario');
        }
      }
    }

    if (!token) {
      router.replace('/login');
    } else {
      setChecking(false);
    }
  }, [token, router, login]);

  // Busca dados do dashboard quando autenticado
  useEffect(() => {
    if (!checking && token) {
      fetchDashboardData();
    }
  }, [checking, token]);

  const fetchDashboardData = async () => {
    setLoading(true);
    setError(null);
    try {
      const resp = await odontoledgerApi.dashboard.indicadoresHoje();
      setData(resp.data);
    } catch (err: any) {
      console.error('Erro ao buscar dashboard:', err);
      setError('Erro ao carregar dados do dashboard');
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

  if (checking) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50">
        <p className="text-slate-500">Carregando dashboard...</p>
      </div>
    );
  }

  // Formatar como moeda
  const formatCurrency = (value: number) => {
    return new Intl.NumberFormat('pt-BR', {
      style: 'currency',
      currency: 'BRL',
    }).format(value);
  };

  return (
    <div className="min-h-screen bg-slate-50 p-6">
      <header className="mb-6 flex items-center justify-between">
        <h1 className="text-2xl font-bold">Dashboard</h1>
        <span className="text-sm text-slate-600">
          Logado como: {usuario?.nome ?? 'Usuário'}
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

          {/* Total em débitos 👈 AQUI ESTÁ! */}
          <div className="rounded-xl bg-white shadow p-4 border-l-4 border-red-500">
            <p className="text-sm text-slate-500">Total em débitos</p>
            <p className="text-2xl font-semibold text-red-600">
              {formatCurrency(data.total_devido)}
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
