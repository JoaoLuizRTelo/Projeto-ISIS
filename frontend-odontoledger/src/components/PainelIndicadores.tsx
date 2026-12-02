"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { odontoledgerApi } from "@/lib/api";
import { usePermissoes } from "@/store/auth";

// Painel de indicadores de desempenho e metas (objetivo secundário 1.2.3).
// Receita = pagamentos (débitos, entradas e parcelas); inadimplência e
// maiores pendências = vw_pendencias_por_paciente; histórico diário =
// indicadores_desempenho, gravado pela rotina diária.

// Paleta do sistema (globals.css): azul forte e azul claro diferem bem em
// luminosidade, então o empilhamento se lê sem cor.
const COR = {
  serie1: "#2563eb",
  serie2: "#93c5fd",
  referencia: "#1e293b",
  grade: "#e2e8f0",
  eixo: "#64748b",
  fundo: "#ffffff",
};

const ESTILO_TOOLTIP = {
  contentStyle: {
    background: COR.fundo,
    border: `1px solid ${COR.grade}`,
    borderRadius: 8,
    boxShadow: "0 10px 24px -6px rgb(15 23 42 / 0.15)",
    fontSize: 12,
    color: COR.referencia,
  },
  cursor: { fill: "rgba(55,48,163,0.06)" },
};

interface MesSerie {
  mes: string;
  receita: number;
  receita_parcelas: number;
  receita_permuta: number;
  meta: number | null;
  percentual_meta: number | null;
  agendamentos: number;
  realizados: number;
  cancelados: number;
  faltas: number;
  capacidade: number;
  taxa_ocupacao: number | null;
}

interface Painel {
  referencia: string;
  mes_atual: MesSerie & {
    projecao: number;
    percentual_projecao: number | null;
    falta_para_meta: number | null;
  };
  serie_mensal: MesSerie[];
  inadimplencia: {
    total_a_receber: number;
    total_vencido: number;
    pacientes_inadimplentes: number;
    pacientes_com_pendencia: number;
    percentual: number | null;
  };
  maiores_pendencias: {
    id: number;
    nome: string;
    telefone: string | null;
    total_devido: number;
    total_vencido: number;
    debitos_vencidos: number;
  }[];
  historico_diario: {
    data: string;
    inadimplencia_percentual: number;
    taxa_ocupacao: number;
  }[];
  parametros_agenda: {
    dentistas_ativos: number;
    hora_inicio: number;
    hora_fim: number;
    duracao_consulta_min: number;
    dias_semana: number[];
  };
}

interface Meta {
  id: number;
  mes: string;
  valor_meta: number;
  realizado: number;
  observacao: string | null;
  definido_por_nome: string | null;
}

const moeda = (v: number) =>
  new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(
    v,
  );

const moedaCurta = (v: number) =>
  new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
    notation: "compact",
    maximumFractionDigits: 1,
  }).format(v);

const pct = (v: number | null | undefined) =>
  v === null || v === undefined ? "—" : `${v.toLocaleString("pt-BR")}%`;

const MESES = [
  "jan", "fev", "mar", "abr", "mai", "jun",
  "jul", "ago", "set", "out", "nov", "dez",
];

const rotuloMes = (mes: string) => {
  const [ano, m] = mes.split("-");
  return `${MESES[Number(m) - 1]}/${ano.slice(2)}`;
};

const rotuloDia = (d: string) => {
  const [, m, dia] = d.split("T")[0].split("-");
  return `${dia}/${m}`;
};

const DIAS = ["", "seg", "ter", "qua", "qui", "sex", "sáb", "dom"];

function Cartao({
  titulo,
  children,
  acao,
}: {
  titulo: string;
  children: React.ReactNode;
  acao?: React.ReactNode;
}) {
  return (
    <section className="ol-cartao p-6">
      <div className="flex items-center justify-between gap-3 mb-5">
        <h3 className="text-sm font-medium text-tinta-2">{titulo}</h3>
        {acao}
      </div>
      {children}
    </section>
  );
}

function BotaoTabela({
  aberta,
  onClick,
}: {
  aberta: boolean;
  onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      className="ol-link text-xs"
      aria-pressed={aberta}
    >
      {aberta ? "Ver gráfico" : "Ver tabela"}
    </button>
  );
}

function Barra({ valor }: { valor: number | null }) {
  const largura = Math.min(Math.max(valor ?? 0, 0), 100);
  return (
    <div
      className="bg-slate-100 h-2.5 w-full rounded-full overflow-hidden"
      role="progressbar"
      aria-valuenow={valor ?? 0}
      aria-valuemin={0}
      aria-valuemax={100}
    >
      <div
        className="h-full rounded-full"
        style={{ width: `${largura}%`, background: COR.serie1 }}
      />
    </div>
  );
}

export default function PainelIndicadores() {
  const { isAdmin } = usePermissoes();
  const [meses, setMeses] = useState(6);
  const [painel, setPainel] = useState<Painel | null>(null);
  const [metas, setMetas] = useState<Meta[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState<string | null>(null);
  const [tabelaReceita, setTabelaReceita] = useState(false);
  const [tabelaOcupacao, setTabelaOcupacao] = useState(false);

  // Formulário de meta (admin)
  const [mesMeta, setMesMeta] = useState("");
  const [valorMeta, setValorMeta] = useState("");
  const [salvandoMeta, setSalvandoMeta] = useState(false);
  const [erroMeta, setErroMeta] = useState<string | null>(null);

  const carregar = useCallback(async () => {
    setCarregando(true);
    setErro(null);
    try {
      const [p, m] = await Promise.all([
        odontoledgerApi.dashboard.painel(meses),
        odontoledgerApi.dashboard.listarMetas(),
      ]);
      setPainel(p.data);
      setMetas(m.data.metas ?? []);
      setMesMeta((atual) => atual || p.data.mes_atual.mes);
    } catch {
      setErro("Não foi possível carregar os indicadores.");
    } finally {
      setCarregando(false);
    }
  }, [meses]);

  useEffect(() => {
    carregar();
  }, [carregar]);

  const salvarMeta = async () => {
    const valor = parseFloat(valorMeta);
    if (!mesMeta || !valor || valor <= 0) {
      setErroMeta("Informe o mês e um valor maior que zero.");
      return;
    }
    setSalvandoMeta(true);
    setErroMeta(null);
    try {
      await odontoledgerApi.dashboard.definirMeta(mesMeta, { valor_meta: valor });
      setValorMeta("");
      await carregar();
    } catch (err: any) {
      setErroMeta(err.response?.data?.erro ?? "Erro ao salvar a meta.");
    } finally {
      setSalvandoMeta(false);
    }
  };

  const removerMeta = async (mes: string) => {
    try {
      await odontoledgerApi.dashboard.removerMeta(mes);
      await carregar();
    } catch (err: any) {
      setErroMeta(err.response?.data?.erro ?? "Erro ao remover a meta.");
    }
  };

  if (carregando && !painel) {
    return (
      <div className="ol-cartao p-8 text-center text-sm text-tinta-3 animate-pulse">
        Carregando indicadores...
      </div>
    );
  }

  if (erro || !painel) {
    return (
      <div
        role="alert"
        className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 flex items-center gap-3"
      >
        {erro}
        <button onClick={carregar} className="ol-link ml-auto">
          Tentar novamente
        </button>
      </div>
    );
  }

  const atual = painel.mes_atual;
  const inad = painel.inadimplencia;
  const agenda = painel.parametros_agenda;

  const serie = painel.serie_mensal.map((m) => ({
    ...m,
    rotulo: rotuloMes(m.mes),
    outras: Math.round((m.receita - m.receita_parcelas) * 100) / 100,
  }));

  const historico = painel.historico_diario.map((h) => ({
    ...h,
    rotulo: rotuloDia(h.data),
  }));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <h2 className="text-lg font-semibold text-slate-800">Desempenho</h2>
        <div
          role="group"
          aria-label="Período"
          className="flex items-center gap-1 rounded-lg bg-white border border-slate-200 p-1"
        >
          {[6, 12].map((n) => (
            <button
              key={n}
              onClick={() => setMeses(n)}
              aria-pressed={meses === n}
              className={`px-3 py-1 rounded-md text-xs font-medium focus-visible:outline-2 focus-visible:outline-anil ${
                meses === n
                  ? "bg-slate-800 text-white"
                  : "text-tinta-2 hover:bg-slate-100"
              }`}
            >
              {n} meses
            </button>
          ))}
        </div>
      </div>

      {/* Números-chave do mês */}
      <div className="grid gap-6 md:grid-cols-3">
        <Cartao titulo={`Meta de ${rotuloMes(atual.mes)}`}>
          {atual.meta ? (
            <>
              <p className="ol-num text-2xl font-bold text-slate-800">
                {pct(atual.percentual_meta)}
              </p>
              <p className="text-xs text-tinta-2 mt-1 mb-4">
                {moeda(atual.receita)} de {moeda(atual.meta)}
              </p>
              <Barra valor={atual.percentual_meta} />
              <p className="text-xs text-tinta-2 mt-4">
                Projeção no ritmo atual: <strong>{moeda(atual.projecao)}</strong>{" "}
                ({pct(atual.percentual_projecao)} da meta)
                {atual.falta_para_meta ? (
                  <> · faltam {moeda(atual.falta_para_meta)}</>
                ) : null}
              </p>
            </>
          ) : (
            <>
              <p className="ol-num text-2xl font-bold text-slate-800">
                {moeda(atual.receita)}
              </p>
              <p className="text-xs text-tinta-2 mt-1">
                Receita do mês até hoje · sem meta definida
                {isAdmin ? " (defina abaixo)" : ""}
              </p>
            </>
          )}
        </Cartao>

        <Cartao titulo="Inadimplência">
          <p className="ol-num text-2xl font-bold text-slate-800">
            {pct(inad.percentual)}
          </p>
          <p className="text-xs text-tinta-2 mt-1 mb-4">
            {moeda(inad.total_vencido)} vencidos de {moeda(inad.total_a_receber)}{" "}
            a receber
          </p>
          <Barra valor={inad.percentual} />
          <p className="text-xs text-tinta-2 mt-4">
            {inad.pacientes_inadimplentes} de {inad.pacientes_com_pendencia}{" "}
            pacientes com pendência estão em atraso
          </p>
        </Cartao>

        <Cartao titulo={`Ocupação da agenda em ${rotuloMes(atual.mes)}`}>
          <p className="ol-num text-2xl font-bold text-slate-800">
            {pct(atual.taxa_ocupacao)}
          </p>
          <p className="text-xs text-tinta-2 mt-1 mb-4">
            {atual.agendamentos} de {atual.capacidade} horários ocupados
          </p>
          <Barra valor={atual.taxa_ocupacao} />
          <p className="text-xs text-tinta-2 mt-4">
            {atual.realizados} realizados · {atual.faltas} faltas ·{" "}
            {atual.cancelados} cancelados
          </p>
        </Cartao>
      </div>

      {/* Receita mensal × meta */}
      <Cartao
        titulo="Receita mensal e meta"
        acao={
          <BotaoTabela
            aberta={tabelaReceita}
            onClick={() => setTabelaReceita((v) => !v)}
          />
        }
      >
        {tabelaReceita ? (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs text-tinta-3 border-b border-linha">
                  <th className="py-2 pr-4 font-normal">Mês</th>
                  <th className="py-2 pr-4 font-medium text-right">Parcelas</th>
                  <th className="py-2 pr-4 font-medium text-right">
                    Demais recebimentos
                  </th>
                  <th className="py-2 pr-4 font-medium text-right">Total</th>
                  <th className="py-2 pr-4 font-medium text-right">Meta</th>
                  <th className="py-2 font-medium text-right">% da meta</th>
                </tr>
              </thead>
              <tbody className="tabular-nums">
                {serie.map((m) => (
                  <tr key={m.mes} className="border-b border-linha/60 last:border-0">
                    <td className="py-2 pr-4">{m.rotulo}</td>
                    <td className="py-2 pr-4 text-right">
                      {moeda(m.receita_parcelas)}
                    </td>
                    <td className="py-2 pr-4 text-right">{moeda(m.outras)}</td>
                    <td className="py-2 pr-4 text-right font-normal">
                      {moeda(m.receita)}
                    </td>
                    <td className="py-2 pr-4 text-right">
                      {m.meta ? moeda(m.meta) : "—"}
                    </td>
                    <td className="py-2 text-right">{pct(m.percentual_meta)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={serie} barCategoryGap="30%">
                <CartesianGrid vertical={false} stroke={COR.grade} />
                <XAxis
                  dataKey="rotulo"
                  tickLine={false}
                  axisLine={{ stroke: COR.grade }}
                  tick={{ fontSize: 12, fill: COR.eixo }}
                />
                <YAxis
                  tickFormatter={moedaCurta}
                  tickLine={false}
                  axisLine={false}
                  width={72}
                  tick={{ fontSize: 12, fill: COR.eixo }}
                />
                <Tooltip
                  formatter={(v, nome) => [moeda(Number(v)), nome]}
                  {...ESTILO_TOOLTIP}
                />
                <Legend
                  wrapperStyle={{ fontSize: 12 }}
                  formatter={(nome) => (
                    <span style={{ color: COR.eixo }}>{nome}</span>
                  )}
                />
                <Bar
                  dataKey="outras"
                  name="Débitos e entradas"
                  stackId="receita"
                  fill={COR.serie1}
                  stroke={COR.fundo}
                  strokeWidth={2}
                />
                <Bar
                  dataKey="receita_parcelas"
                  name="Parcelas"
                  stackId="receita"
                  fill={COR.serie2}
                  stroke={COR.fundo}
                  strokeWidth={2}
                  radius={[6, 6, 0, 0]}
                />
                <Line
                  dataKey="meta"
                  name="Meta"
                  stroke={COR.referencia}
                  strokeDasharray="6 4"
                  strokeWidth={2}
                  dot={{ r: 4, fill: COR.referencia, stroke: COR.fundo, strokeWidth: 2 }}
                  connectNulls={false}
                />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        )}
      </Cartao>

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Ocupação mensal */}
        <Cartao
          titulo="Taxa de ocupação da agenda (%)"
          acao={
            <BotaoTabela
              aberta={tabelaOcupacao}
              onClick={() => setTabelaOcupacao((v) => !v)}
            />
          }
        >
          {tabelaOcupacao ? (
            <table className="w-full text-sm tabular-nums">
              <thead>
                <tr className="text-left text-xs text-tinta-3 border-b border-linha">
                  <th className="py-2 pr-4 font-normal">Mês</th>
                  <th className="py-2 pr-4 font-medium text-right">Ocupados</th>
                  <th className="py-2 pr-4 font-medium text-right">Capacidade</th>
                  <th className="py-2 font-medium text-right">Taxa</th>
                </tr>
              </thead>
              <tbody>
                {serie.map((m) => (
                  <tr key={m.mes} className="border-b border-linha/60 last:border-0">
                    <td className="py-2 pr-4">{m.rotulo}</td>
                    <td className="py-2 pr-4 text-right">{m.agendamentos}</td>
                    <td className="py-2 pr-4 text-right">{m.capacidade}</td>
                    <td className="py-2 text-right">{pct(m.taxa_ocupacao)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <div className="h-56">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={serie} barCategoryGap="30%">
                  <CartesianGrid vertical={false} stroke={COR.grade} />
                  <XAxis
                    dataKey="rotulo"
                    tickLine={false}
                    axisLine={{ stroke: COR.grade }}
                    tick={{ fontSize: 12, fill: COR.eixo }}
                  />
                  <YAxis
                    unit="%"
                    tickLine={false}
                    axisLine={false}
                    width={48}
                    tick={{ fontSize: 12, fill: COR.eixo }}
                  />
                  <Tooltip
                    formatter={(v) => [pct(Number(v)), "Ocupação"]}
                    {...ESTILO_TOOLTIP}
                  />
                  <Bar
                    dataKey="taxa_ocupacao"
                    name="Ocupação"
                    fill={COR.serie1}
                    radius={[6, 6, 0, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
          <p className="text-xs text-tinta-3 mt-4 leading-relaxed">
            Capacidade = {agenda.dentistas_ativos} dentista(s) ×{" "}
            {agenda.hora_inicio}h–{agenda.hora_fim}h em horários de{" "}
            {agenda.duracao_consulta_min} min ×{" "}
            {agenda.dias_semana.map((d) => DIAS[d]).join(", ")}. Cancelamentos
            liberam o horário; faltas não.
          </p>
        </Cartao>

        {/* Histórico diário */}
        <Cartao titulo="Inadimplência dia a dia (%)">
          {historico.length < 2 ? (
            <p className="text-sm text-tinta-3 py-10 text-center">
              {historico.length === 0
                ? "O histórico começa quando a rotina diária gravar o primeiro dia."
                : `Histórico iniciado em ${historico[0].rotulo}: o gráfico aparece a partir do segundo dia.`}
            </p>
          ) : (
            <div className="h-56">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={historico}>
                  <CartesianGrid vertical={false} stroke={COR.grade} />
                  <XAxis
                    dataKey="rotulo"
                    tickLine={false}
                    axisLine={{ stroke: COR.grade }}
                    tick={{ fontSize: 12, fill: COR.eixo }}
                    minTickGap={24}
                  />
                  <YAxis
                    unit="%"
                    tickLine={false}
                    axisLine={false}
                    width={48}
                    tick={{ fontSize: 12, fill: COR.eixo }}
                  />
                  <Tooltip
                    formatter={(v) => [pct(Number(v)), "Inadimplência"]}
                    {...ESTILO_TOOLTIP}
                  />
                  <Line
                    dataKey="inadimplencia_percentual"
                    name="Inadimplência"
                    stroke={COR.serie1}
                    strokeWidth={2}
                    dot={false}
                    activeDot={{ r: 5, stroke: COR.fundo, strokeWidth: 2 }}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}
          <p className="text-xs text-tinta-3 mt-4 leading-relaxed">
            Parte do valor a receber (débitos e parcelas) que já venceu. Gravado
            uma vez por dia pela rotina diária.
          </p>
        </Cartao>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Cartao titulo="Maiores valores em atraso">
          {painel.maiores_pendencias.length === 0 ? (
            <p className="text-sm text-tinta-3">Nenhum paciente em atraso.</p>
          ) : (
            <table className="w-full text-sm tabular-nums">
              <thead>
                <tr className="text-left text-xs text-tinta-3 border-b border-linha">
                  <th className="py-2 pr-4 font-normal">Paciente</th>
                  <th className="py-2 pr-4 font-medium text-right">Em atraso</th>
                  <th className="py-2 font-medium text-right">Total devido</th>
                </tr>
              </thead>
              <tbody>
                {painel.maiores_pendencias.map((p) => (
                  <tr key={p.id} className="border-b border-linha/60 last:border-0">
                    <td className="py-2 pr-4">
                      <Link
                        href={`/pacientes/${p.id}`}
                        className="ol-link"
                      >
                        {p.nome}
                      </Link>
                    </td>
                    <td className="py-2 pr-4 text-right">
                      {moeda(p.total_vencido)}
                    </td>
                    <td className="py-2 text-right">{moeda(p.total_devido)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Cartao>

        <Cartao titulo="Metas de receita">
          {isAdmin && (
            <div className="flex flex-wrap items-end gap-3 mb-6">
              <label className="text-xs text-tinta-2">
                Mês
                <input
                  type="month"
                  value={mesMeta}
                  onChange={(e) => setMesMeta(e.target.value)}
                  className="ol-campo block mt-1.5 py-2!"
                />
              </label>
              <label className="text-xs text-tinta-2">
                Valor (R$)
                <input
                  type="number"
                  min="0.01"
                  step="100"
                  value={valorMeta}
                  onChange={(e) => setValorMeta(e.target.value)}
                  className="ol-campo block mt-1.5 w-36! py-2!"
                />
              </label>
              <button
                onClick={salvarMeta}
                disabled={salvandoMeta}
                className="ol-botao-primario"
              >
                {salvandoMeta ? "Salvando..." : "Salvar meta"}
              </button>
              {erroMeta && (
                <p className="w-full text-xs text-deve">{erroMeta}</p>
              )}
            </div>
          )}
          {metas.length === 0 ? (
            <p className="text-sm text-tinta-3">
              Nenhuma meta definida
              {isAdmin ? "." : " — o administrador define as metas."}
            </p>
          ) : (
            <table className="w-full text-sm tabular-nums">
              <thead>
                <tr className="text-left text-xs text-tinta-3 border-b border-linha">
                  <th className="py-2 pr-4 font-normal">Mês</th>
                  <th className="py-2 pr-4 font-medium text-right">Meta</th>
                  <th className="py-2 pr-4 font-medium text-right">Realizado</th>
                  <th className="py-2 font-medium text-right">%</th>
                  {isAdmin && <th className="py-2" />}
                </tr>
              </thead>
              <tbody>
                {metas.slice(0, 12).map((m) => (
                  <tr key={m.id} className="border-b border-linha/60 last:border-0">
                    <td className="py-2 pr-4">{rotuloMes(m.mes)}</td>
                    <td className="py-2 pr-4 text-right">{moeda(m.valor_meta)}</td>
                    <td className="py-2 pr-4 text-right">{moeda(m.realizado)}</td>
                    <td className="py-2 text-right">
                      {pct(Math.round((m.realizado * 1000) / m.valor_meta) / 10)}
                    </td>
                    {isAdmin && (
                      <td className="py-2 pl-3 text-right">
                        <button
                          onClick={() => removerMeta(m.mes)}
                          className="text-xs text-deve hover:underline underline-offset-2"
                        >
                          Remover
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Cartao>
      </div>
    </div>
  );
}
