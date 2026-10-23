import { Navigate } from "react-router-dom";
import { useAuth } from "../lib/authContext";

export function StaffProtectedRoute({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth();

  if (loading) return null;
  if (!user) return <Navigate to="/login" replace />;

  // El rol staff es global (independiente de los roles de cada servidor).
  // Si el usuario logueado no lo tiene, no puede ver nada del backoffice.
  if (user.rol !== "staff") {
    return <Navigate to="/unauthorized" replace />;
  }

  return <>{children}</>;
}
