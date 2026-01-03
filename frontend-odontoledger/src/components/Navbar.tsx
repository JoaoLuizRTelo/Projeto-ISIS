// src/components/Navbar.tsx
'use client';

import Link from 'next/link';
import { useAuthStore } from '@/store/auth';
import { Button } from '@/components/ui/button';

export function Navbar() {
  const { usuario, logout } = useAuthStore();

  return (
    <nav className="bg-white border-b border-gray-200 shadow-sm">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex justify-between items-center h-16">
          {/* Logo */}
          <div className="flex items-center">
            <Link href="/" className="text-3xl font-bold text-blue-600">
              🦷 OdontoLedger
            </Link>
          </div>

          {/* Menu */}
          <div className="flex items-center gap-6">
            {usuario ? (
              <>
                <span className="text-sm text-gray-700">
                  👋 {usuario.nome}
                </span>
                <Button 
                  variant="outline" 
                  onClick={() => {
                    logout();
                    window.location.href = '/login';
                  }}
                >
                  Sair
                </Button>
              </>
            ) : (
              <Button asChild>
                <Link href="/login">Entrar</Link>
              </Button>
            )}
          </div>
        </div>
      </div>
    </nav>
  );
}
