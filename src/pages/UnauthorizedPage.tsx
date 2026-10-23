import { useAuth } from "../lib/authContext";

export function UnauthorizedPage() {
  const { logout } = useAuth();

  return (
    <div className="unauthorized-page">
      <h1>Sin permisos de moderador</h1>
      <p>Tu cuenta no tiene el rol necesario para entrar al panel de moderación.</p>
      <button className="secondary-button" onClick={logout} type="button">
        Volver a iniciar sesión
      </button>
    </div>
  );
}
