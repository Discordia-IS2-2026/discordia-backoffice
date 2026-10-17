import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../lib/authContext";
import { apiClient } from "../lib/apiClient";

export function StaffHomePage() {
  const { user, logout } = useAuth();
  const [gatewayOk, setGatewayOk] = useState<boolean | null>(null);

  // Confirma que el Gateway realmente exige rol staff para esta ruta,
  // no solo que el frontend lo "aparente".
  useEffect(() => {
    apiClient
      .get("/admin/ping")
      .then(() => setGatewayOk(true))
      .catch(() => setGatewayOk(false));
  }, []);

  const statusClass =
    gatewayOk === null ? "staff-status-pending" : gatewayOk ? "staff-status-ok" : "staff-status-fail";
  const statusText = gatewayOk === null ? "verificando..." : gatewayOk ? "OK" : "denegado";

  return (
    <div className="staff-shell">
      <header className="staff-topbar">
        <h1>Discordia — Panel de moderación</h1>
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <span className="staff-badge">⚑ Moderador</span>
          <button className="secondary-button" onClick={logout} type="button">
            Cerrar sesión
          </button>
        </div>
      </header>

      <main className="staff-content">
        <section className="staff-card">
          <h2>Sesión actual</h2>
          <p className="field-help" style={{ margin: 0 }}>
            Ingresaste como <strong>{user?.name}</strong> ({user?.email})
          </p>
        </section>

        <section className="staff-card">
          <h2>Acceso administrativo al Gateway</h2>
          <span className={`staff-status ${statusClass}`}>
            <span className="staff-status-dot" aria-hidden="true" />
            {statusText}
          </span>
        </section>

        <section className="staff-card">
          <h2>Herramientas</h2>
          <ul className="staff-todo-list">
            <li>
              <Link to="/staff/users">Listado de usuarios con filtros</Link>
            </li>
          </ul>
        </section>

        {/* Las pantallas de administración reales (suspender usuario,
            listado de servidores, expedientes) son historias obligatorias
            de checkpoints posteriores. Esta pantalla mínima solo garantiza
            que el corrector puede entrar y que la protección por rol
            staff funciona de punta a punta. */}
        <section className="staff-card">
          <h2>Próximamente</h2>
          <ul className="staff-todo-list">
            <li>Suspender / reactivar usuarios</li>
            <li>Listado de servidores de la plataforma</li>
          </ul>
        </section>
      </main>
    </div>
  );
}
