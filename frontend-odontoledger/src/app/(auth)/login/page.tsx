//frontend-odontoledger\src\app\(auth)\login\page.tsx

"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useAuthStore } from "@/store/auth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { odontoledgerApi } from "@/lib/api";

export default function LoginPage() {
  const [email, setEmail] = useState("");
  const [senha, setSenha] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const router = useRouter();
  const login = useAuthStore((state) => state.login);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);

    try {
      const resp = await odontoledgerApi.auth.login({ email, senha });
      const { token, usuario } = resp.data;
      login(token, usuario);
      router.push("/dashboard");
    } catch (err: any) {
const msg =
        err?.response?.data?.mensagem ||
        err?.response?.data?.erro ||
        "Erro ao fazer login";
      setError(msg);
        } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="h-screen flex items-center justify-center relative overflow-hidden "
    >
      {/* <Image src="/Frame 1.png" alt="Background" fill className="object-cover" /> */}
      <div className="absolute lg:flex hidden bg-[#9da5cb] w-[130vw] h-[40vw] rotate-10  top-[20vw]" style={{boxShadow: "30px 0 30px rgba(0,0,0,0.5)"}}></div>
      <div className="absolute lg:flex hidden bg-[#a2a8ce] w-[130vw] h-[40vw] rotate-10  top-[25vw]"></div>
      <div className="absolute lg:flex hidden bg-[#9DB7CB] w-[130vw] h-[60vw] rotate-45 left-[-50vw] top-[20vw]" style={{boxShadow: "100px 0 20px rgba(0,0,0,0.5)"}}></div>
      <div className="absolute lg:flex hidden bg-[#a5bbcd] w-[130vw] h-[60vw] rotate-45 left-[-55vw] top-[20vw]"></div>
      <div className="w-full max-w-md px-4 overflow-hidden">
        <Card className="backdrop-blur-md bg-white/30 border border-black/20 rounded-2xl">
          <CardHeader className="space-y-1 text-center">
            <CardTitle className="text-3xl font-bold text-black">
              Odonto Ledger
            </CardTitle>
            <CardDescription className="text-black text-sm">
              Entre com suas credenciais para acessar o sistema
            </CardDescription>
          </CardHeader>

          <CardContent>
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="email" className="text-black font-medium">
                  Email
                </Label>
                <Input
                  id="email"
                  type="email"
                  placeholder="seu@email.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                  disabled={loading}
                  className="bg-white/60 backdrop-blur-sm border-blue-200/50 focus:border-blue-400 focus:ring-blue-400/20"
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="senha" className="text-black font-medium">
                  Senha
                </Label>
                <Input
                  id="senha"
                  type="password"
                  placeholder="••••••••"
                  value={senha}
                  onChange={(e) => setSenha(e.target.value)}
                  required
                  disabled={loading}
                  className="bg-white/60 backdrop-blur-sm border-blue-200/50 focus:border-blue-400 focus:ring-blue-400/20"
                />
              </div>

              {error && (
                <div className="bg-red-100/80 backdrop-blur-sm text-red-700 text-sm p-3 rounded-lg border border-red-200/50">
                  {error}
                </div>
              )}

              <Button
                type="submit"
                className="w-full bg-blue-600 hover:bg-blue-700 text-white font-medium shadow-lg shadow-blue-500/30 transition-all duration-200"
                disabled={loading}
              >
                {loading ? "Entrando..." : "Entrar"}
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
