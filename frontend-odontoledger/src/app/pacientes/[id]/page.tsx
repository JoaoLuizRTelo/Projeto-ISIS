"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { odontoledgerApi } from "@/lib/api";

// ── Tipos ────────────────────────────────────────────────────────────────────

interface Paciente {
  id: number;
  nome: string;
  cpf: string;
  data_nascimento: string;
  genero: string;
  email: string;
  telefone: string;
  endereco: string;
  cidade: string;
  estado: string;
  cep: string;
  profissao: string;
  data_primeiro_atendimento: string | null;
  data_criacao: string;
}

interface Debito {
  id: number;
  descricao: string;
  valor_total: number;
  saldo_devedor: number;
  data_vencimento: string;
  status: string;
}

interface Agendamento {
  id: number;
  data_agendamento: string;
  hora_agendamento: string;
  status: string;
  observacoes: string;
  dentista_nome: string;
}

interface Historico {
  id: number;
  data_consulta: string;
  queixa_principal: string | null;
  diagnostico: string | null;
  tratamento_realizado: string | null;
  medicacoes: string | null;
  observacoes: string | null;
  proxima_consulta: string | null;
}

interface DetalhesPaciente {
  paciente: Paciente;
  debitos: Debito[];
  agendamentos: Agendamento[];
  historico: Historico[];
}

// ── Helpers ───────────────────────────────────────────────────────────────────

const formatarData = (data: string | null | undefined) => {
  if (!data) return "—";
  const [ano, mes, dia] = data.split("T")[0].split("-");
  return `${dia}/${mes}/${ano}`;
};

const formatarMoeda = (valor: number) =>
  new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(
    valor,
  );

const generoLabel: Record<string, string> = {
  m: "Masculino",
  f: "Feminino",
  outro: "Outro",
};

const statusBadge: Record<string, string> = {
  confirmado: "bg-green-100 text-green-700",
  agendado: "bg-blue-100 text-blue-700",
  cancelado: "bg-red-100 text-red-700",
  realizado: "bg-slate-100 text-slate-600",
  pendente: "bg-yellow-100 text-yellow-700",
  pago: "bg-green-100 text-green-700",
  vencido: "bg-red-100 text-red-700",
};

// ── Componentes auxiliares ────────────────────────────────────────────────────

function InfoItem({ label, value }: { label: string; value?: string | null }) {
  return (
    <div>
      <p className="text-xs text-slate-400 mb-0.5">{label}</p>
      <p className="text-sm text-slate-800 font-medium">{value || "—"}</p>
    </div>
  );
}

function Secao({
  titulo,
  children,
}: {
  titulo: string;
  children: React.ReactNode;
}) {
  return (
    <div className="bg-white rounded-xl shadow p-5">
      <h2 className="text-sm font-semibold text-slate-500 uppercase tracking-wide mb-4">
        {titulo}
      </h2>
      {children}
    </div>
  );
}

// ── Página ────────────────────────────────────────────────────────────────────

export default function DetalhePacientePage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [dados, setDados] = useState<DetalhesPaciente | null>(null);
  const [loading, setLoading] = useState(true);
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    if (!id) return;
    odontoledgerApi.pacientes
      .buscar(Number(id))
      .then((resp) => setDados(resp.data))
      .catch(() => setErro("Paciente não encontrado."))
      .finally(() => setLoading(false));
  }, [id]);

  if (loading)
    return (
      <div className="bg-slate-50 flex items-center justify-center text-slate-400 text-sm">
        Carregando...
      </div>
    );

  if (erro || !dados)
    return (
      <div className="bg-slate-50 flex flex-col items-center justify-center gap-3">
        <p className="text-red-600 text-sm">{erro ?? "Erro desconhecido."}</p>
        <button
          onClick={() => router.back()}
          className="text-sm text-blue-600 hover:underline"
        >
          <svg
                xmlns="http://www.w3.org/2000/svg"
                viewBox="0 0 100 100"
                width="32"
                height="32"
              >
                <line
                  x1="75"
                  y1="50"
                  x2="25"
                  y2="50"
                  stroke="#2d6be4"
                  strokeWidth="8"
                  strokeLinecap="round"
                />
                <polyline
                  points="45,30 25,50 45,70"
                  fill="none"
                  stroke="#2d6be4"
                  strokeWidth="8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg> Voltar
        </button>
      </div>
    );

  const { paciente, debitos, agendamentos, historico } = dados;
  const totalDevido = debitos.reduce((acc, d) => acc + d.saldo_devedor, 0);

  return (
    <div className="bg-slate-50 p-6">
      <div className="max-w-5xl mx-auto space-y-5">
        {/* Cabeçalho */}
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-3">
            <button
              onClick={() => router.back()}
              className="text-slate-400 hover:text-slate-700 transition-colors"
            >
              <svg
                xmlns="http://www.w3.org/2000/svg"
                viewBox="0 0 100 100"
                width="32"
                height="32"
              >
                <line
                  x1="75"
                  y1="50"
                  x2="25"
                  y2="50"
                  stroke="#2d6be4"
                  strokeWidth="8"
                  strokeLinecap="round"
                />
                <polyline
                  points="45,30 25,50 45,70"
                  fill="none"
                  stroke="#2d6be4"
                  strokeWidth="8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </button>
            <div>
              <h1 className="text-2xl font-bold text-slate-800">
                {paciente.nome}
              </h1>
              <p className="text-sm text-slate-400">
                Cadastrado em {formatarData(paciente.data_criacao)}
              </p>
            </div>
          </div>
          <Link
            href={`/pacientes/editar/${paciente.id}`}
            className="shrink-0 rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 transition-colors"
          >
            Editar
          </Link>
        </div>

        {/* Indicadores rápidos */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="bg-white rounded-xl shadow p-4">
            <p className="text-xs text-slate-400">1º atendimento</p>
            <p className="text-base font-semibold text-slate-800 mt-0.5">
              {formatarData(paciente.data_primeiro_atendimento)}
            </p>
          </div>
          <div className="bg-white rounded-xl shadow p-4">
            <p className="text-xs text-slate-400">Agendamentos</p>
            <p className="text-base font-semibold text-blue-600 mt-0.5">
              {agendamentos.length}
            </p>
          </div>
          <div className="bg-white rounded-xl shadow p-4">
            <p className="text-xs text-slate-400">Histórico clínico</p>
            <p className="text-base font-semibold text-slate-800 mt-0.5">
              {historico.length}
            </p>
          </div>
          <div
            className={`rounded-xl shadow p-4 ${totalDevido > 0 ? "bg-red-50 border-l-4 border-red-500" : "bg-white"}`}
          >
            <p className="text-xs text-slate-400">Total em débitos</p>
            <p
              className={`text-base font-semibold mt-0.5 ${totalDevido > 0 ? "text-red-600" : "text-green-600"}`}
            >
              {totalDevido > 0 ? formatarMoeda(totalDevido) : "Sem débitos"}
            </p>
          </div>
        </div>

        {/* Grid principal */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {/* Dados pessoais */}
          <Secao titulo="Dados Pessoais">
            <div className="grid grid-cols-2 gap-4">
              <InfoItem label="Nome completo" value={paciente.nome} />
              <InfoItem label="CPF" value={paciente.cpf} />
              <InfoItem
                label="Data de nascimento"
                value={formatarData(paciente.data_nascimento)}
              />
              <InfoItem
                label="Gênero"
                value={generoLabel[paciente.genero] ?? paciente.genero}
              />
              <InfoItem label="Profissão" value={paciente.profissao} />
            </div>
          </Secao>

          {/* Contato */}
          <Secao titulo="Contato & Endereço">
            <div className="grid grid-cols-2 gap-4">
              <InfoItem label="E-mail" value={paciente.email} />
              <InfoItem label="Telefone" value={paciente.telefone} />
              <div className="col-span-2">
                <InfoItem label="Endereço" value={paciente.endereco} />
              </div>
              <InfoItem label="Cidade" value={paciente.cidade} />
              <InfoItem label="Estado" value={paciente.estado} />
              <InfoItem label="CEP" value={paciente.cep} />
            </div>
          </Secao>

          {/* Débitos */}
          <Secao titulo={`Débitos em aberto (${debitos.length})`}>
            <div className="mb-3 flex justify-end">
              <Link
                href={`/pacientes/${paciente.id}/debitos`}
                className="inline-flex items-center gap-1.5 rounded-lg bg-red-50 border border-red-200 px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-100 transition-colors"
              >
                💳 Gerenciar Débitos
              </Link>
            </div>
            {debitos.length === 0 ? (
              <p className="text-sm text-slate-400 py-2">
                Nenhum débito em aberto.
              </p>
            ) : (
              <div className="space-y-2">
                {debitos.map((d) => (
                  <div
                    key={d.id}
                    className="flex items-start justify-between gap-2 p-3 rounded-lg bg-slate-50 border border-slate-100"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-slate-800 truncate">
                        {d.descricao}
                      </p>
                      <p className="text-xs text-slate-400 mt-0.5">
                        Vence em {formatarData(d.data_vencimento)}
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="text-sm font-semibold text-red-600">
                        {formatarMoeda(d.saldo_devedor)}
                      </p>
                      <span
                        className={`inline-block text-xs px-2 py-0.5 rounded-full mt-0.5 ${statusBadge[d.status] ?? "bg-slate-100 text-slate-600"}`}
                      >
                        {d.status}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Secao>

          {/* Últimos agendamentos */}
          <Secao titulo={`Últimos agendamentos (${agendamentos.length})`}>
            {agendamentos.length === 0 ? (
              <p className="text-sm text-slate-400 py-2">
                Nenhum agendamento encontrado.
              </p>
            ) : (
              <div className="space-y-2">
                {agendamentos.map((a) => (
                  <div
                    key={a.id}
                    className="flex items-start justify-between gap-2 p-3 rounded-lg bg-slate-50 border border-slate-100"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-slate-800">
                        {formatarData(a.data_agendamento)}
                        {a.hora_agendamento &&
                          ` às ${a.hora_agendamento.slice(0, 5)}`}
                      </p>
                      <p className="text-xs text-slate-400 mt-0.5 truncate">
                        {a.dentista_nome && `Dr(a). ${a.dentista_nome}`}
                        {a.observacoes && ` — ${a.observacoes}`}
                      </p>
                    </div>
                    <span
                      className={`shrink-0 text-xs px-2 py-0.5 rounded-full ${statusBadge[a.status] ?? "bg-slate-100 text-slate-600"}`}
                    >
                      {a.status}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </Secao>
        </div>

        {/* Histórico clínico */}
        {historico.length > 0 && (
          <Secao titulo={`Histórico clínico (${historico.length})`}>
            <div className="space-y-2">
              {historico.map((h) => (
                <div
                  key={h.id}
                  className="flex gap-3 p-3 rounded-lg bg-slate-50 border border-slate-100"
                >
                  <div className="shrink-0 text-xs text-slate-400 w-20 pt-0.5">
                    {formatarData(h.data_consulta)}
                  </div>
                  <div className="min-w-0 space-y-0.5">
                    {h.queixa_principal && (
                      <p className="text-sm font-medium text-slate-700">
                        {h.queixa_principal}
                      </p>
                    )}
                    {h.diagnostico && (
                      <p className="text-sm text-slate-500">
                        <span className="font-medium text-slate-400">Diagnóstico: </span>
                        {h.diagnostico}
                      </p>
                    )}
                    {h.tratamento_realizado && (
                      <p className="text-sm text-slate-500">
                        <span className="font-medium text-slate-400">Tratamento: </span>
                        {h.tratamento_realizado}
                      </p>
                    )}
                    {h.medicacoes && (
                      <p className="text-sm text-slate-500">
                        <span className="font-medium text-slate-400">Medicações: </span>
                        {h.medicacoes}
                      </p>
                    )}
                    {h.observacoes && (
                      <p className="text-sm text-slate-500">
                        <span className="font-medium text-slate-400">Observações: </span>
                        {h.observacoes}
                      </p>
                    )}
                    {h.proxima_consulta && (
                      <p className="text-xs text-slate-400">
                        Próxima consulta: {formatarData(h.proxima_consulta)}
                      </p>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </Secao>
        )}
      </div>
    </div>
  );
}
