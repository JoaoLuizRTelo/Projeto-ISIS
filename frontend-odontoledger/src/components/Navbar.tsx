"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { useAuthStore, usePermissoes, type TipoUsuario } from "@/store/auth";
import { NotificacoesPanel } from "@/components/NotificacoesPanel";
import { AlterarSenhaDialog } from "@/components/AlterarSenhaDialog";

// ── Ícones ───────────────────────────────────────────────────────────────────

function IconHome({ className }: { className?: string }) {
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
        d="M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3m-6 0a1 1 0 001-1v-4a1 1 0 011-1h2a1 1 0 011 1v4a1 1 0 001 1m-6 0h6"
      />
    </svg>
  );
}

function IconCalendar({ className }: { className?: string }) {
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

function IconDebit({ className }: { className?: string }) {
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
        d="M3 10h18M7 15h1m4 0h1m-7 4h12a3 3 0 003-3V8a3 3 0 00-3-3H6a3 3 0 00-3 3v8a3 3 0 003 3z"
      />
    </svg>
  );
}

function IconUsers({ className }: { className?: string }) {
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

function IconLogout({ className }: { className?: string }) {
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
        d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1"
      />
    </svg>
  );
}

function IconInstallments({ className }: { className?: string }) {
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
        d="M9 7h6m0 10v-3m-3 3h.01M9 17h.01M9 14h.01M12 14h.01M15 11h.01M12 11h.01M9 11h.01M7 21h10a2 2 0 002-2V5a2 2 0 00-2-2H7a2 2 0 00-2 2v14a2 2 0 002 2z"
      />
    </svg>
  );
}

function IconProcedures({ className }: { className?: string }) {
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
        d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-6 9l2 2 4-4"
      />
    </svg>
  );
}

function IconShield({ className }: { className?: string }) {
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
        d="M12 3l7 3v5c0 4.4-3 8.5-7 10-4-1.5-7-5.6-7-10V6l7-3z"
      />
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={1.8}
        d="M12 11.5a1.7 1.7 0 100-3.4 1.7 1.7 0 000 3.4zm0 0v3"
      />
    </svg>
  );
}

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
        d="M15 17h5l-1.4-1.4A2 2 0 0118 14.2V11a6 6 0 00-4-5.7V5a2 2 0 10-4 0v.3A6 6 0 006 11v3.2a2 2 0 01-.6 1.4L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9"
      />
    </svg>
  );
}

function IconChart({ className }: { className?: string }) {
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
        d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z"
      />
    </svg>
  );
}

function IconAudit({ className }: { className?: string }) {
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
        d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-3 7h3m-3 4h3m-6-4h.01M9 16h.01"
      />
    </svg>
  );
}

function IconKey({ className }: { className?: string }) {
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
        d="M15 7a4 4 0 11-3.5 5.9L8 16.4V19H5v-3l6.1-6.1A4 4 0 0115 7z"
      />
    </svg>
  );
}

// ── Links ─────────────────────────────────────────────────────────────────────

type NavItem = {
  href: string;
  label: string;
  Icon: (props: { className?: string }) => React.JSX.Element;
  exact: boolean;
  sub: boolean;
  /** Perfis que enxergam o item. Ausente = todos os autenticados. */
  perfis?: TipoUsuario[];
};

const NAV_ITEMS: NavItem[] = [
  {
    href: "/dashboard",
    label: "Dashboard",
    Icon: IconHome,
    exact: true,
    sub: false,
  },
  {
    href: "/agendamentos",
    label: "Agendamentos",
    Icon: IconCalendar,
    exact: false,
    sub: false,
  },
  {
    href: "/debitos",
    label: "Débitos",
    Icon: IconDebit,
    exact: false,
    sub: false,
  },
  {
    href: "/parcelamentos",
    label: "Parcelamentos",
    Icon: IconInstallments,
    exact: false,
    sub: false,
  },
  {
    href: "/cobrancas",
    label: "Cobranças",
    Icon: IconBell,
    exact: false,
    sub: false,
    perfis: ["admin", "secretaria"],
  },
  {
    href: "/relatorios",
    label: "Relatórios",
    Icon: IconChart,
    exact: false,
    sub: false,
    perfis: ["admin", "secretaria"],
  },
  {
    href: "/pacientes",
    label: "Pacientes",
    Icon: IconUsers,
    exact: true,
    sub: false,
  },
  {
    href: "/procedimentos",
    label: "Procedimentos",
    Icon: IconProcedures,
    exact: false,
    sub: false,
  },
  {
    href: "/usuarios",
    label: "Usuários",
    Icon: IconShield,
    exact: false,
    sub: false,
    // Requisito não funcional de segurança: gestão de contas só para o admin.
    perfis: ["admin"],
  },
  {
    href: "/auditoria",
    label: "Auditoria",
    Icon: IconAudit,
    exact: false,
    sub: false,
    // LGPD: quem fez o quê, só para o admin.
    perfis: ["admin"],
  },
];

// ── Componente ────────────────────────────────────────────────────────────────

export function Navbar() {
  const { usuario, logout } = useAuthStore();
  const { perfil, rotuloPerfil } = usePermissoes();
  const pathname = usePathname();
  const [trocaSenhaAberta, setTrocaSenhaAberta] = useState(false);
  // Menu de celular: a barra lateral abre por hover, que não existe no toque.
  const [menuAberto, setMenuAberto] = useState(false);

  useEffect(() => {
    if (!menuAberto) return;
    const fechar = (e: KeyboardEvent) =>
      e.key === "Escape" && setMenuAberto(false);
    document.addEventListener("keydown", fechar);
    return () => document.removeEventListener("keydown", fechar);
  }, [menuAberto]);

  if (!usuario) return null;

  const isActive = (href: string, exact: boolean) =>
    exact ? pathname === href : pathname.startsWith(href);

  // Esconder o item é conveniência de UI; quem barra de fato é o
  // `require_role` do backend.
  const itensVisiveis = NAV_ITEMS.filter(
    (item) =>
      !item.perfis || (perfil !== undefined && item.perfis.includes(perfil)),
  );

  const sair = () => {
    logout();
    window.location.href = "/login";
  };

  return (
    <>
      {/* ── Celular: barra superior + gaveta ── */}
      <header className="md:hidden sticky top-0 z-40 flex items-center h-14 px-3 bg-marinho text-white shadow-sm">
        <button
          onClick={() => setMenuAberto(true)}
          aria-label="Abrir menu"
          aria-expanded={menuAberto}
          className="p-2 -ml-1 rounded-lg text-slate-200 hover:bg-white/10"
        >
          <svg
            className="w-6 h-6"
            fill="none"
            stroke="currentColor"
            viewBox="0 0 24 24"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2}
              d="M4 6h16M4 12h16M4 18h16"
            />
          </svg>
        </button>
        <Link href="/dashboard" className="ml-2 flex items-center gap-2">
          <span className="text-xl">🦷</span>
          <span className="text-base font-bold text-white">
            OdontoLedger
          </span>
        </Link>
      </header>

      {menuAberto && (
        <div
          className="md:hidden fixed inset-0 z-50"
          role="dialog"
          aria-modal="true"
          aria-label="Menu"
        >
          <button
            className="absolute inset-0 bg-black/40"
            aria-label="Fechar menu"
            onClick={() => setMenuAberto(false)}
          />
          <nav className="absolute left-0 top-0 h-full w-72 max-w-[85vw] bg-marinho shadow-xl flex flex-col [&_span]:opacity-100!">
            <div className="flex items-center justify-between h-14 px-4 border-b border-white/10">
              <span className="text-base font-bold text-white">
                🦷 OdontoLedger
              </span>
              <button
                onClick={() => setMenuAberto(false)}
                aria-label="Fechar menu"
                className="p-2 rounded-lg text-slate-300 hover:bg-white/10"
              >
                ✕
              </button>
            </div>
            <div className="flex-1 overflow-y-auto py-2">
              {itensVisiveis.map(({ href, label, Icon, exact }) => {
                const active = isActive(href, exact);
                return (
                  <Link
                    key={href}
                    href={href}
                    onClick={() => setMenuAberto(false)}
                    className={`flex items-center gap-3 h-12 mx-2 px-3 rounded-lg text-sm font-medium ${
                      active
                        ? "bg-anil text-white"
                        : "text-slate-300 hover:bg-white/10 hover:text-white"
                    }`}
                  >
                    <Icon className="w-5 h-5 shrink-0" />
                    {label}
                  </Link>
                );
              })}
              <NotificacoesPanel />
            </div>
            <div className="border-t border-white/10 p-3 space-y-1">
              <p className="px-2 text-sm text-slate-100 truncate">
                {usuario.nome}
                {rotuloPerfil && (
                  <span className="block text-xs text-slate-400">
                    {rotuloPerfil}
                  </span>
                )}
              </p>
              <button
                onClick={() => {
                  setMenuAberto(false);
                  setTrocaSenhaAberta(true);
                }}
                className="flex items-center gap-3 h-11 w-full px-2 rounded-lg text-sm text-slate-300 hover:bg-white/10 hover:text-white"
              >
                <IconKey className="w-5 h-5" /> Alterar senha
              </button>
              <button
                onClick={sair}
                className="flex items-center gap-3 h-11 w-full px-2 rounded-lg text-sm text-red-300 hover:bg-red-500/15 hover:text-red-200"
              >
                <IconLogout className="w-5 h-5" /> Sair
              </button>
            </div>
          </nav>
        </div>
      )}

      {/* ── Desktop: barra lateral que expande no hover ── */}
      <nav className="group fixed left-0 top-0 h-screen w-16 hover:w-56 transition-all duration-200 ease-in-out bg-marinho shadow-lg z-50 hidden md:flex flex-col overflow-hidden">
        {/* Logo */}
        <Link
          href="/dashboard"
          className="flex items-center h-16 px-4.5 border-b border-white/10 shrink-0"
        >
          <span className="text-2xl shrink-0">🦷</span>
          <span className="ml-3 text-base font-bold text-white whitespace-nowrap opacity-0 group-hover:opacity-100 transition-opacity duration-150 delay-75">
            OdontoLedger
          </span>
        </Link>

        {/* Links de navegação */}
        <div className="flex-1 py-3 space-y-0.5 overflow-y-auto overflow-x-hidden">
          {itensVisiveis.map(({ href, label, Icon, exact, sub }) => {
            const active = isActive(href, exact);
            return (
              <Link
                key={href}
                href={href}
                title={label}
                className={`flex items-center h-10 rounded-lg mx-2 transition-colors ${
                  sub ? "pl-4.5" : "pl-3"
                } ${
                  active
                    ? "bg-anil text-white"
                    : "text-slate-300 hover:bg-white/10 hover:text-white"
                }`}
              >
                <Icon className="w-5 h-5 shrink-0" />
                <span className="ml-3 text-sm font-medium whitespace-nowrap opacity-0 group-hover:opacity-100 transition-opacity duration-150 delay-75">
                  {label}
                </span>
              </Link>
            );
          })}

          <NotificacoesPanel />
        </div>

        {/* Usuário + Sair */}
        <div className="border-t border-white/10 p-2 shrink-0">
          <div className="flex items-center h-10 px-2 mb-1">
            <div className="w-7 h-7 rounded-full bg-anil text-white flex items-center justify-center text-xs font-bold shrink-0 uppercase">
              {usuario.nome.charAt(0)}
            </div>
            <div className="ml-3 min-w-0 whitespace-nowrap opacity-0 group-hover:opacity-100 transition-opacity duration-150 delay-75">
              <p className="text-xs text-slate-100 truncate leading-tight">
                {usuario.nome}
              </p>
              {rotuloPerfil && (
                <p className="text-[10px] text-slate-400 truncate leading-tight">
                  {rotuloPerfil}
                </p>
              )}
            </div>
          </div>

          <button
            onClick={() => setTrocaSenhaAberta(true)}
            title="Alterar senha"
            className="flex items-center h-10 w-full px-2 rounded-lg text-slate-300 hover:bg-white/10 hover:text-white transition-colors"
          >
            <IconKey className="w-5 h-5 shrink-0 ml-px" />
            <span className="ml-3 text-sm font-medium whitespace-nowrap opacity-0 group-hover:opacity-100 transition-opacity duration-150 delay-75">
              Alterar senha
            </span>
          </button>

          <button
            onClick={sair}
            title="Sair"
            className="flex items-center h-10 w-full px-2 rounded-lg text-red-300 hover:bg-red-500/15 hover:text-red-200 transition-colors"
          >
            <IconLogout className="w-5 h-5 shrink-0 ml-px" />
            <span className="ml-3 text-sm font-medium whitespace-nowrap opacity-0 group-hover:opacity-100 transition-opacity duration-150 delay-75">
              Sair
            </span>
          </button>
        </div>
      </nav>

      <AlterarSenhaDialog
        aberto={trocaSenhaAberta}
        onFechar={() => setTrocaSenhaAberta(false)}
      />
    </>
  );
}
