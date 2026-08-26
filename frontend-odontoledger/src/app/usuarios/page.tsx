"use client";

import { useCallback, useEffect, useState } from "react";
import axios from "axios";
import { useRouter } from "next/navigation";
import { odontoledgerApi } from "@/lib/api";
import {
  ROTULO_PERFIL,
  useAuthStore,
  usePermissoes,
  type TipoUsuario,
} from "@/store/auth";

interface Usuario {
  id: number;
  nome: string;
  email: string;
  tipo_usuario: TipoUsuario;
  ativo: boolean;
  data_criacao: string | null;
}

const PERFIS_SELECIONAVEIS: TipoUsuario[] = ["admin", "dentista", "secretaria"];
const MIN_SENHA = 8;

const CORES_PERFIL: Record<TipoUsuario, string> = {
  admin: "bg-purple-50 text-purple-700 border-purple-200",
  dentista: "bg-sky-50 text-sky-700 border-sky-200",
  secretaria: "bg-emerald-50 text-emerald-700 border-emerald-200",
  paciente: "bg-slate-50 text-slate-600 border-slate-200",
};

/** Descreve o que cada perfil pode fazer — espelha `require_role` do backend. */
const PODERES_PERFIL: Record<string, string> = {
  admin: "Acesso total, incluindo gestão de usuários.",
  dentista: "Agenda e pacientes; consulta o financeiro sem alterá-lo.",
  secretaria:
    "Agenda, pacientes e todo o financeiro (débitos e parcelamentos).",
};

function mensagemDeErro(e: unknown, padrao: string): string {
  if (axios.isAxiosError(e)) {
    return (e.response?.data as { erro?: string })?.erro ?? padrao;
  }
  return padrao;
}

const CAMPO =
  "w-full h-10 px-3 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500";

export default function UsuariosPage() {
  const router = useRouter();
  const { isAdmin } = usePermissoes();
  const usuarioLogado = useAuthStore((s) => s.usuario);

  const [usuarios, setUsuarios] = useState<Usuario[]>([]);
  const [incluirInativos, setIncluirInativos] = useState(true);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState("");
  const [aviso, setAviso] = useState("");
  const [emEdicao, setEmEdicao] = useState<Usuario | null>(null);
  const [criando, setCriando] = useState(false);

  // O backend já barra com 403; isto só evita mostrar uma tela vazia.
  useEffect(() => {
    if (!isAdmin) router.replace("/dashboard");
  }, [isAdmin, router]);

  const carregar = useCallback(async () => {
    setCarregando(true);
    setErro("");
    try {
      const resp = await odontoledgerApi.usuarios.listar({
        incluir_inativos: incluirInativos,
      });
      setUsuarios(resp.data.usuarios ?? []);
    } catch (e) {
      setErro(mensagemDeErro(e, "Não foi possível carregar os usuários."));
    } finally {
      setCarregando(false);
    }
  }, [incluirInativos]);

  useEffect(() => {
    if (isAdmin) carregar();
  }, [isAdmin, carregar]);

  const alternarAtivo = async (usuario: Usuario) => {
    setErro("");
    setAviso("");
    try {
      if (usuario.ativo) {
        await odontoledgerApi.usuarios.desativar(usuario.id);
        setAviso(`${usuario.nome} foi desativado.`);
      } else {
        await odontoledgerApi.usuarios.atualizar(usuario.id, { ativo: true });
        setAviso(`${usuario.nome} foi reativado.`);
      }
      carregar();
    } catch (e) {
      setErro(mensagemDeErro(e, "Não foi possível alterar o status."));
    }
  };

  if (!isAdmin) return null;

  return (
    <div className="bg-slate-50 min-h-screen p-6">
      <div className="max-w-5xl mx-auto">
        <div className="mb-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-slate-800">Usuários</h1>
            <p className="text-sm text-slate-500 mt-0.5">
              Contas de acesso e perfis de permissão da clínica.
            </p>
          </div>
          <button
            onClick={() => {
              setCriando(true);
              setEmEdicao(null);
            }}
            className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 transition-colors"
          >
            + Novo usuário
          </button>
        </div>

        {/* Legenda dos perfis */}
        <div className="mb-4 grid gap-2 sm:grid-cols-3">
          {PERFIS_SELECIONAVEIS.map((perfil) => (
            <div
              key={perfil}
              className={`rounded-lg border px-3 py-2 ${CORES_PERFIL[perfil]}`}
            >
              <p className="text-xs font-semibold">{ROTULO_PERFIL[perfil]}</p>
              <p className="text-[11px] opacity-80 leading-snug mt-0.5">
                {PODERES_PERFIL[perfil]}
              </p>
            </div>
          ))}
        </div>

        {erro && (
          <p className="mb-4 text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
            {erro}
          </p>
        )}
        {aviso && (
          <p className="mb-4 text-sm text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2">
            {aviso}
          </p>
        )}

        <label className="mb-3 flex items-center gap-2 text-sm text-slate-600">
          <input
            type="checkbox"
            checked={incluirInativos}
            onChange={(e) => setIncluirInativos(e.target.checked)}
            className="rounded border-slate-300"
          />
          Mostrar usuários inativos
        </label>

        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 border-b border-slate-200">
                <tr className="text-left text-xs font-semibold text-slate-500 uppercase tracking-wide">
                  <th className="px-4 py-3">Nome</th>
                  <th className="px-4 py-3">E-mail</th>
                  <th className="px-4 py-3">Perfil</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {carregando && (
                  <tr>
                    <td
                      colSpan={5}
                      className="px-4 py-8 text-center text-slate-500"
                    >
                      Carregando…
                    </td>
                  </tr>
                )}
                {!carregando && usuarios.length === 0 && (
                  <tr>
                    <td
                      colSpan={5}
                      className="px-4 py-8 text-center text-slate-500"
                    >
                      Nenhum usuário encontrado.
                    </td>
                  </tr>
                )}
                {usuarios.map((u) => {
                  const souEu = u.id === usuarioLogado?.id;
                  return (
                    <tr
                      key={u.id}
                      className={u.ativo ? "" : "bg-slate-50/60 text-slate-400"}
                    >
                      <td className="px-4 py-3 font-medium text-slate-800">
                        {u.nome}
                        {souEu && (
                          <span className="ml-2 text-[10px] font-normal text-slate-400">
                            (você)
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-slate-600">{u.email}</td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-block rounded-full border px-2 py-0.5 text-xs font-medium ${CORES_PERFIL[u.tipo_usuario]}`}
                        >
                          {ROTULO_PERFIL[u.tipo_usuario]}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`text-xs font-medium ${u.ativo ? "text-emerald-600" : "text-slate-400"}`}
                        >
                          {u.ativo ? "Ativo" : "Inativo"}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <button
                          onClick={() => {
                            setEmEdicao(u);
                            setCriando(false);
                          }}
                          className="text-xs font-medium text-indigo-600 hover:underline"
                        >
                          Editar
                        </button>
                        {!souEu && (
                          <button
                            onClick={() => alternarAtivo(u)}
                            className={`ml-3 text-xs font-medium hover:underline ${
                              u.ativo ? "text-red-600" : "text-emerald-600"
                            }`}
                          >
                            {u.ativo ? "Desativar" : "Reativar"}
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {(criando || emEdicao) && (
        <FormularioUsuario
          usuario={emEdicao}
          souEu={emEdicao?.id === usuarioLogado?.id}
          onFechar={() => {
            setCriando(false);
            setEmEdicao(null);
          }}
          onSalvo={(mensagem) => {
            setCriando(false);
            setEmEdicao(null);
            setAviso(mensagem);
            carregar();
          }}
        />
      )}
    </div>
  );
}

// ── Formulário de criação/edição ──────────────────────────────────────────────

function FormularioUsuario({
  usuario,
  souEu,
  onFechar,
  onSalvo,
}: {
  usuario: Usuario | null;
  souEu: boolean;
  onFechar: () => void;
  onSalvo: (mensagem: string) => void;
}) {
  const editando = usuario !== null;
  const [nome, setNome] = useState(usuario?.nome ?? "");
  const [email, setEmail] = useState(usuario?.email ?? "");
  const [senha, setSenha] = useState("");
  const [tipoUsuario, setTipoUsuario] = useState<TipoUsuario>(
    usuario?.tipo_usuario ?? "secretaria",
  );
  const [erro, setErro] = useState("");
  const [enviando, setEnviando] = useState(false);

  const enviar = async (evento: React.FormEvent) => {
    evento.preventDefault();
    setErro("");
    setEnviando(true);
    try {
      if (editando) {
        // `senha` só entra no payload quando o admin realmente digitou uma.
        await odontoledgerApi.usuarios.atualizar(usuario.id, {
          nome,
          email,
          tipo_usuario: tipoUsuario,
          ...(senha ? { senha } : {}),
        });
        onSalvo(`${nome} foi atualizado.`);
      } else {
        await odontoledgerApi.usuarios.criar({
          nome,
          email,
          senha,
          tipo_usuario: tipoUsuario,
        });
        onSalvo(`${nome} foi criado.`);
      }
    } catch (e) {
      setErro(mensagemDeErro(e, "Não foi possível salvar o usuário."));
    } finally {
      setEnviando(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center p-4">
      <div
        className="absolute inset-0 bg-slate-900/40"
        onClick={onFechar}
        aria-hidden
      />
      <div className="relative w-full max-w-sm bg-white rounded-xl shadow-2xl p-6">
        <h2 className="text-base font-bold text-slate-900">
          {editando ? "Editar usuário" : "Novo usuário"}
        </h2>

        <form onSubmit={enviar} className="mt-4 space-y-3">
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              Nome
            </label>
            <input
              value={nome}
              onChange={(e) => setNome(e.target.value)}
              className={CAMPO}
              required
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              E-mail
            </label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className={CAMPO}
              required
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              Perfil
            </label>
            <select
              value={tipoUsuario}
              onChange={(e) => setTipoUsuario(e.target.value as TipoUsuario)}
              className={CAMPO}
              disabled={souEu}
            >
              {PERFIS_SELECIONAVEIS.map((p) => (
                <option key={p} value={p}>
                  {ROTULO_PERFIL[p]}
                </option>
              ))}
            </select>
            <p className="mt-1 text-[11px] text-slate-400 leading-snug">
              {souEu
                ? "Você não pode alterar o seu próprio perfil."
                : PODERES_PERFIL[tipoUsuario]}
            </p>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              {editando ? "Nova senha (opcional)" : "Senha"}
            </label>
            <input
              type="password"
              autoComplete="new-password"
              value={senha}
              onChange={(e) => setSenha(e.target.value)}
              className={CAMPO}
              minLength={senha ? MIN_SENHA : undefined}
              required={!editando}
              placeholder={editando ? "Deixe em branco para manter" : ""}
            />
            <p className="mt-1 text-[11px] text-slate-400">
              Mínimo de {MIN_SENHA} caracteres.
            </p>
          </div>

          {erro && (
            <p className="text-xs text-red-600 bg-red-50 rounded-md px-3 py-2">
              {erro}
            </p>
          )}

          <div className="flex gap-2 pt-1">
            <button
              type="button"
              onClick={onFechar}
              className="flex-1 h-10 rounded-lg border border-slate-300 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={enviando}
              className="flex-1 h-10 rounded-lg bg-indigo-600 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
            >
              {enviando ? "Salvando…" : "Salvar"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
