"use client";

import { useEffect } from "react";
import { useRouter, usePathname } from "next/navigation";
import { useAuthStore } from "@/store/auth";

export function AuthGuard({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const { token, isInitialized } = useAuthStore();

  useEffect(() => {
    if (!isInitialized) return;

    const isPublicPath = pathname === "/login";
    const isRootPath = pathname === "/";

    if (!token && !isPublicPath) {
      // Se não tem token e tenta acessar uma página privada (incluindo o root)
      router.replace("/login");
    } else if (token && (isPublicPath || isRootPath)) {
      // Se tem token e tenta acessar login ou a raiz, manda para o dashboard
      router.replace("/dashboard");
    }
  }, [token, isInitialized, pathname, router]);

  // Enquanto não hidratou o estado do localStorage, podemos mostrar um loading se quisermos
  // ou apenas renderizar o children. No entanto, para evitar "flash" de conteúdo privado,
  // é melhor não renderizar nada ou mostrar um spinner se estiver em rota privada sem token.

  if (!isInitialized) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary"></div>
      </div>
    );
  }

  return <>{children}</>;
}
