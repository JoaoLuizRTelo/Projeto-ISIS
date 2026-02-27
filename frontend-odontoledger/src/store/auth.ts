import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";

interface Usuario {
  id: number;
  nome: string;
  email: string;
}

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
