import { redirect } from "next/navigation";

export default function RootPage() {
  // O AuthGuard no layout cuidará do redirecionamento real baseado no estado de auth.
  // No entanto, ter este arquivo evita erros de 'not found' no root.
  return null;
}
