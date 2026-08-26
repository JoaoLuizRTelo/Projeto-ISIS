"use client";

import { useState } from "react";
import axios from "axios";
import { odontoledgerApi } from "@/lib/api";

const MIN_CARACTERES = 8; // igual a SENHA_MIN_CARACTERES do backend

export function AlterarSenhaDialog({
  aberto,
  onFechar,
}: {
  aberto: boolean;
  onFechar: () => void;
}) {
  const [senhaAtual, setSenhaAtual] = useState("");
  const [novaSenha, setNovaSenha] = useState("");
  const [confirmacao, setConfirmacao] = useState("");
  const [erro, setErro] = useState("");
  const [sucesso, setSucesso] = useState("");
  const [enviando, setEnviando] = useState(false);

  if (!aberto) return null;

  const limpar = () => {
    setSenhaAtual("");
    setNovaSenha("");
    setConfirmacao("");
    setErro("");
    setSucesso("");
  };

  const fechar = () => {
    limpar();
    onFechar();
  };

  const enviar = async (evento: React.FormEvent) => {
    evento.preventDefault();
    setErro("");
    setSucesso("");

    if (novaSenha !== confirmacao) {
      setErro("A confirmação não confere com a nova senha.");
      return;
    }
    if (novaSenha.length < MIN_CARACTERES) {
      setErro(`A nova senha deve ter pelo menos ${MIN_CARACTERES} caracteres.`);
      return;
    }

    setEnviando(true);
    try {
      await odontoledgerApi.auth.alterarSenha({
        senha_atual: senhaAtual,
        nova_senha: novaSenha,
      });
      setSucesso("Senha alterada com sucesso.");
      setSenhaAtual("");
      setNovaSenha("");
      setConfirmacao("");
      setTimeout(fechar, 1500);
    } catch (e) {
      // O interceptor do api.ts desloga em 401; aqui o 401 é "senha atual
      // incorreta", então a mensagem do backend é o que interessa.
      const mensagem = axios.isAxiosError(e)
        ? (e.response?.data as { erro?: string })?.erro
        : undefined;
      setErro(mensagem ?? "Não foi possível alterar a senha.");
    } finally {
      setEnviando(false);
    }
  };

  const campo =
    "w-full h-10 px-3 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500";

  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center p-4">
      <div
        className="absolute inset-0 bg-slate-900/40"
        onClick={fechar}
        aria-hidden
      />
      <div className="relative w-full max-w-sm bg-white rounded-xl shadow-2xl p-6">
        <h2 className="text-base font-bold text-slate-900">Alterar senha</h2>
        <p className="mt-1 text-xs text-slate-500">
          Confirme a senha atual para definir uma nova.
        </p>

        <form onSubmit={enviar} className="mt-4 space-y-3">
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              Senha atual
            </label>
            <input
              type="password"
              autoComplete="current-password"
              value={senhaAtual}
              onChange={(e) => setSenhaAtual(e.target.value)}
              className={campo}
              required
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              Nova senha
            </label>
            <input
              type="password"
              autoComplete="new-password"
              value={novaSenha}
              onChange={(e) => setNovaSenha(e.target.value)}
              className={campo}
              minLength={MIN_CARACTERES}
              required
            />
            <p className="mt-1 text-[11px] text-slate-400">
              Mínimo de {MIN_CARACTERES} caracteres.
            </p>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              Confirmar nova senha
            </label>
            <input
              type="password"
              autoComplete="new-password"
              value={confirmacao}
              onChange={(e) => setConfirmacao(e.target.value)}
              className={campo}
              required
            />
          </div>

          {erro && (
            <p className="text-xs text-red-600 bg-red-50 rounded-md px-3 py-2">
              {erro}
            </p>
          )}
          {sucesso && (
            <p className="text-xs text-emerald-700 bg-emerald-50 rounded-md px-3 py-2">
              {sucesso}
            </p>
          )}

          <div className="flex gap-2 pt-1">
            <button
              type="button"
              onClick={fechar}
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
