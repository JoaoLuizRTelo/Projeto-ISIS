import { create } from 'zustand';

interface AuthState {
  token: string | null;
  usuario: { id: number; nome: string; email: string } | null;
  login: (token: string, usuario: any) => void;
  logout: () => void;
}

export const useAuthStore = create<AuthState>((set) => ({
  token: null,
  usuario: null,
  login: (token, usuario) => {
    localStorage.setItem('token', token);
    set({ token, usuario });
  },
  logout: () => {
    localStorage.removeItem('token');
    set({ token: null, usuario: null });
  }
}));
