"use client";

import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { odontoledgerApi } from "@/lib/api";

// ── Tipos ─────────────────────────────────────────────────────────────────────

export interface Notificacao {
  id: number;
  tipo: string;
  titulo: string;
  mensagem: string;
  lida: boolean;
  prioridade: number;
  data_criacao: string;
}

// Espelha as constantes TIPO_* de backend/app/services/notificacoes_service.py.
const APARENCIA_POR_TIPO: Record<
  string,
  { emoji: string; cor: string; rotulo: string }
> = {
  debito_criado: {
    emoji: "💰",
    cor: "bg-amber-50 text-amber-700",
    rotulo: "Débito",
  },
  parcela_a_vencer: {
    emoji: "📅",
    cor: "bg-sky-50 text-sky-700",
    rotulo: "A vencer",
  },
  parcela_vencida: {
    emoji: "⚠️",
    cor: "bg-red-50 text-red-700",
    rotulo: "Vencida",
  },
  cobranca: {
    emoji: "📣",
    cor: "bg-orange-50 text-orange-700",
    rotulo: "Cobrança",
  },
  consulta_do_dia: {
    emoji: "🦷",
    cor: "bg-indigo-50 text-indigo-700",
    rotulo: "Agenda",
  },
  agendamento_criado: {
    emoji: "🗓️",
    cor: "bg-emerald-50 text-emerald-700",
    rotulo: "Agendamento",
  },
  agendamento_cancelado: {
    emoji: "🚫",
    cor: "bg-rose-50 text-rose-700",
    rotulo: "Cancelamento",
  },
};

const APARENCIA_PADRAO = {
  emoji: "🔔",
  cor: "bg-slate-100 text-slate-600",
  rotulo: "Aviso",
};

function aparencia(tipo: string) {
  return APARENCIA_POR_TIPO[tipo] ?? APARENCIA_PADRAO;
}

/** "agora há pouco", "há 3 h", "12/08 14:30" conforme a idade do aviso. */
function tempoRelativo(iso: string): string {
  const data = new Date(iso);
  if (Number.isNaN(data.getTime())) return "";

  const minutos = Math.floor((Date.now() - data.getTime()) / 60000);
  if (minutos < 1) return "agora há pouco";
  if (minutos < 60) return `há ${minutos} min`;
  if (minutos < 1440) return `há ${Math.floor(minutos / 60)} h`;
  if (minutos < 10080) return `há ${Math.floor(minutos / 1440)} d`;

  return data.toLocaleString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

// ── Ícone ─────────────────────────────────────────────────────────────────────

function IconBell({ className }: { className?: string }) {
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
        d="M15 17h5l-1.4-1.4A2 2 0 0118 14.2V11a6 6 0 10-12 0v3.2c0 .5-.2 1-.6 1.4L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9"
      />
    </svg>
  );
}

// ── Componente ────────────────────────────────────────────────────────────────

export function NotificacoesPanel() {
  const [aberto, setAberto] = useState(false);
  const painelRef = useRef<HTMLDivElement>(null);
  const queryClient = useQueryClient();

  // Enquanto fechado só busca a contagem (resposta minúscula, pode ir a cada
  // 60 s); ao abrir, carrega a lista completa.
  const { data: contagem } = useQuery({
    queryKey: ["notificacoes", "contagem"],
    queryFn: async () =>
      (await odontoledgerApi.notificacoes.contagem()).data as {
        nao_lidas: number;
      },
    refetchInterval: 60_000,
    refetchOnWindowFocus: true,
  });

  const { data: lista, isLoading } = useQuery({
    queryKey: ["notificacoes", "lista"],
    queryFn: async () =>
      (await odontoledgerApi.notificacoes.listar({ limit: 30 })).data as {
        notificacoes: Notificacao[];
        nao_lidas: number;
      },
    enabled: aberto,
  });

  const invalidar = () => {
    queryClient.invalidateQueries({ queryKey: ["notificacoes"] });
  };

  const marcarUma = useMutation({
    mutationFn: (id: number) => odontoledgerApi.notificacoes.marcarComoLida(id),
    onSuccess: invalidar,
  });

  const marcarTodas = useMutation({
    mutationFn: () => odontoledgerApi.notificacoes.marcarTodasComoLidas(),
    onSuccess: invalidar,
  });

  // Fecha ao clicar fora ou apertar Esc.
  useEffect(() => {
    if (!aberto) return;

    const aoClicarFora = (evento: MouseEvent) => {
      if (!painelRef.current?.contains(evento.target as Node)) setAberto(false);
    };
    const aoTeclar = (evento: KeyboardEvent) => {
      if (evento.key === "Escape") setAberto(false);
    };

    document.addEventListener("mousedown", aoClicarFora);
    document.addEventListener("keydown", aoTeclar);
    return () => {
      document.removeEventListener("mousedown", aoClicarFora);
      document.removeEventListener("keydown", aoTeclar);
    };
  }, [aberto]);

  const naoLidas = lista?.nao_lidas ?? contagem?.nao_lidas ?? 0;
  const notificacoes = lista?.notificacoes ?? [];

  return (
    <>
      {/* Sino — mesma anatomia dos links da Navbar */}
      <button
        onClick={() => setAberto((v) => !v)}
        title="Notificações"
        aria-label={`Notificações${naoLidas > 0 ? `, ${naoLidas} não lida(s)` : ""}`}
        className={`relative flex items-center h-10 w-[calc(100%-1rem)] rounded-lg mx-2 pl-3 transition-colors ${
          aberto
            ? "bg-indigo-50 text-indigo-700"
            : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
        }`}
      >
        <span className="relative shrink-0">
          <IconBell className="w-5 h-5" />
          {naoLidas > 0 && (
            <span className="absolute -top-1.5 -right-1.5 min-w-4 h-4 px-1 rounded-full bg-red-500 text-white text-[10px] font-bold flex items-center justify-center">
              {naoLidas > 99 ? "99+" : naoLidas}
            </span>
          )}
        </span>
        <span className="ml-3 text-sm font-medium whitespace-nowrap opacity-0 group-hover:opacity-100 transition-opacity duration-150 delay-75">
          Notificações
        </span>
      </button>

      {/* Central de notificações */}
      {aberto && (
        <div
          ref={painelRef}
          className="fixed left-16 top-0 h-screen w-[380px] max-w-[calc(100vw-4rem)] bg-white border-r border-slate-200 shadow-2xl z-[60] flex flex-col"
        >
          <div className="flex items-center justify-between px-4 h-16 border-b border-slate-100 shrink-0">
            <div>
              <h2 className="text-sm font-bold text-slate-900">Notificações</h2>
              <p className="text-xs text-slate-500">
                {naoLidas > 0
                  ? `${naoLidas} não lida(s)`
                  : "Tudo em dia por aqui"}
              </p>
            </div>
            <div className="flex items-center gap-1">
              {naoLidas > 0 && (
                <button
                  onClick={() => marcarTodas.mutate()}
                  disabled={marcarTodas.isPending}
                  className="text-xs font-medium text-indigo-600 hover:text-indigo-800 hover:underline disabled:opacity-50"
                >
                  Marcar todas
                </button>
              )}
              <button
                onClick={() => setAberto(false)}
                aria-label="Fechar"
                className="w-7 h-7 rounded-md text-slate-400 hover:bg-slate-100 hover:text-slate-700 flex items-center justify-center text-lg leading-none"
              >
                ×
              </button>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto">
            {isLoading && (
              <p className="p-4 text-sm text-slate-500">Carregando…</p>
            )}

            {!isLoading && notificacoes.length === 0 && (
              <div className="p-8 text-center">
                <span className="text-3xl">🔔</span>
                <p className="mt-2 text-sm text-slate-500">
                  Nenhuma notificação por enquanto.
                </p>
              </div>
            )}

            {notificacoes.map((n) => {
              const estilo = aparencia(n.tipo);
              return (
                <div
                  key={n.id}
                  className={`px-4 py-3 border-b border-slate-100 transition-colors ${
                    n.lida ? "bg-white" : "bg-indigo-50/40"
                  }`}
                >
                  <div className="flex gap-3">
                    <span
                      className={`shrink-0 w-8 h-8 rounded-lg flex items-center justify-center text-base ${estilo.cor}`}
                      title={estilo.rotulo}
                    >
                      {estilo.emoji}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-start gap-2">
                        <p
                          className={`text-sm leading-snug ${
                            n.lida
                              ? "text-slate-600"
                              : "font-semibold text-slate-900"
                          }`}
                        >
                          {n.titulo}
                        </p>
                        {!n.lida && (
                          <span className="mt-1.5 shrink-0 w-2 h-2 rounded-full bg-indigo-500" />
                        )}
                      </div>
                      <p className="mt-0.5 text-xs text-slate-500 leading-relaxed">
                        {n.mensagem}
                      </p>
                      <div className="mt-1.5 flex items-center gap-3">
                        <span className="text-[11px] text-slate-400">
                          {tempoRelativo(n.data_criacao)}
                        </span>
                        {n.prioridade >= 3 && (
                          <span className="text-[10px] font-semibold uppercase tracking-wide text-red-600">
                            Urgente
                          </span>
                        )}
                        {!n.lida && (
                          <button
                            onClick={() => marcarUma.mutate(n.id)}
                            disabled={marcarUma.isPending}
                            className="text-[11px] font-medium text-indigo-600 hover:underline disabled:opacity-50"
                          >
                            Marcar como lida
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </>
  );
}
