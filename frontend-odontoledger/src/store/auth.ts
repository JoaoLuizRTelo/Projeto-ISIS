import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";

export type TipoUsuario = "admin" | "dentista" | "secretaria" | "paciente";

interface Usuario {
  id: number;
  nome: string;
  email: string;
  tipo_usuario?: TipoUsuario;
}

/** Perfis que podem registrar débitos, pagamentos e parcelamentos. */
export const PERFIS_FINANCEIRO: TipoUsuario[] = ["admin", "secretaria"];

/** Perfis da equipe da clínica (tudo menos o perfil `paciente`). */
export const PERFIS_CLINICA: TipoUsuario[] = [
  "admin",
  "dentista",
  "secretaria",
];

/** Quem escreve no prontuário — a secretária lê, mas não registra clínica. */
export const PERFIS_PRONTUARIO: TipoUsuario[] = ["admin", "dentista"];

export const ROTULO_PERFIL: Record<TipoUsuario, string> = {
  admin: "Administrador",
  dentista: "Dentista",
  secretaria: "Secretária",
  paciente: "Paciente",
};

interface AuthState {
  token: string | null;
  usuario: Usuario | null;
  isInitialized: boolean;
  login: (token: string, usuario: Usuario) => void;
  logout: () => void;
  setInitialized: (val: boolean) => void;
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set) => ({
      token: null,
      usuario: null,
      isInitialized: false,
      login: (token, usuario) => {
        set({ token, usuario });
      },
      logout: () => {
        set({ token: null, usuario: null });
      },
      setInitialized: (val) => set({ isInitialized: val }),
    }),
    {
      name: "auth-storage",
      storage: createJSONStorage(() => localStorage),
      onRehydrateStorage: () => (state) => {
        state?.setInitialized(true);
      },
    },
  ),
);

/**
 * Lê `tipo_usuario` do payload do JWT.
 *
 * Sessões abertas antes desta versão têm o usuário persistido no localStorage
 * sem `tipo_usuario`; o token, porém, sempre carrega o perfil. Isso evita que
 * um usuário já logado veja o menu errado até refazer o login.
 */
function lerPerfilDoToken(token: string | null): TipoUsuario | undefined {
  if (!token) return undefined;
  try {
    const payload = token.split(".")[1];
    const json = atob(payload.replace(/-/g, "+").replace(/_/g, "/"));
    return JSON.parse(json).tipo_usuario as TipoUsuario | undefined;
  } catch {
    return undefined;
  }
}

/**
 * Permissões da interface. Espelha `require_role` do backend — que continua
 * sendo a autoridade: esconder um botão não é controle de acesso.
 */
export function usePermissoes() {
  const usuario = useAuthStore((s) => s.usuario);
  const token = useAuthStore((s) => s.token);
  const perfil = usuario?.tipo_usuario ?? lerPerfilDoToken(token);

  return {
    perfil,
    rotuloPerfil: perfil ? ROTULO_PERFIL[perfil] : "",
    isAdmin: perfil === "admin",
    podeFinanceiro: perfil !== undefined && PERFIS_FINANCEIRO.includes(perfil),
    podeClinica: perfil !== undefined && PERFIS_CLINICA.includes(perfil),
    podeProntuario: perfil !== undefined && PERFIS_PRONTUARIO.includes(perfil),
  };
}
