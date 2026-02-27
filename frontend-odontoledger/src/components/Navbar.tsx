"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useAuthStore } from "@/store/auth";

const PACIENTES_LINKS = [
  { href: "/pacientes", label: "Ver Pacientes" },
  { href: "/pacientes/cadastro", label: "Cadastrar Paciente" },
  { href: "/pacientes/editar", label: "Editar Paciente" },
];

const NAV_LINKS = [
  { href: "/dashboard", label: "Dashboard" },
  { href: "/agendamentos", label: "Agendamentos" },
];

export function Navbar() {
  const { usuario, logout } = useAuthStore();
  const pathname = usePathname();

  if (!usuario) return null;

  const isActive = (href: string) =>
    href === "/dashboard" ? pathname === href : pathname.startsWith(href);

  const pacientesAtivo = pathname.startsWith("/pacientes");

  return (
    <nav className="bg-white border-b border-gray-200 shadow-sm sticky top-0 z-50">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between h-16">
          {/* Logo */}
          <Link href="/dashboard" className="flex items-center gap-2 shrink-0">
            <span className="text-2xl">🦷</span>
            <span className="text-lg font-bold text-blue-600 hidden sm:block">
              OdontoLedger
            </span>
          </Link>

          {/* Links de navegação */}
          <div className="flex items-center gap-1">
            {NAV_LINKS.map(({ href, label }) => (
              <Link
                key={href}
                href={href}
                className={`px-3 py-2 rounded-lg text-sm font-medium transition-colors ${
                  isActive(href)
                    ? "bg-blue-50 text-blue-700"
                    : "text-gray-600 hover:bg-gray-100 hover:text-gray-900"
                }`}
              >
                {label}
              </Link>
            ))}

            {/* Dropdown Pacientes */}
            <div className="relative group">
              <button
                className={`flex items-center gap-1 px-3 py-2 rounded-lg text-sm font-medium transition-colors ${
                  pacientesAtivo
                    ? "bg-blue-50 text-blue-700"
                    : "text-gray-600 hover:bg-gray-100 hover:text-gray-900"
                }`}
              >
                Pacientes
                <svg
                  className="w-3.5 h-3.5 mt-px transition-transform group-hover:rotate-180"
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M19 9l-7 7-7-7"
                  />
                </svg>
              </button>

              {/* Menu suspenso */}
              <div className="absolute left-0 top-full mt-1 w-48 bg-white border border-gray-200 rounded-xl shadow-lg opacity-0 invisible group-hover:opacity-100 group-hover:visible transition-all duration-150">
                {PACIENTES_LINKS.map(({ href, label }) => (
                  <Link
                    key={href}
                    href={href}
                    className={`block px-4 py-2.5 text-sm first:rounded-t-xl last:rounded-b-xl transition-colors ${
                      pathname === href ||
                      (href !== "/pacientes" && pathname.startsWith(href))
                        ? "bg-blue-50 text-blue-700 font-medium"
                        : "text-gray-700 hover:bg-gray-50"
                    }`}
                  >
                    {label}
                  </Link>
                ))}
              </div>
            </div>
          </div>

          {/* Usuário + Sair */}
          <div className="flex items-center gap-3 shrink-0">
            <span className="hidden sm:block text-sm text-gray-500">
              {usuario.nome}
            </span>
            <button
              onClick={() => {
                logout();
                window.location.href = "/login";
              }}
              className="px-3 py-2 rounded-lg border border-gray-300 text-sm font-medium text-gray-600 hover:bg-gray-50 transition-colors"
            >
              Sair
            </button>
          </div>
        </div>
      </div>
    </nav>
  );
}
