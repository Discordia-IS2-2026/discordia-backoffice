import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { StaffLayout } from "../components/StaffLayout";
import { useAuth } from "../lib/authContext";
import { apiClient } from "../lib/apiClient";

export function StaffHomePage() {
  const { user } = useAuth();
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
    <StaffLayout>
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
            <Link to="/staff/users">Usuarios: listado, suspensión y reactivación</Link>
          </li>
          <li>
            <Link to="/staff/servers">Servidores: listado, suspensión y reactivación</Link>
          </li>
          <li>
            <Link to="/staff/metrics">Métricas globales de la plataforma</Link>
          </li>
          <li>
            <Link to="/staff/incidents">Incidentes: publicación, resolución e historial</Link>
          </li>
        </ul>
      </section>
    </StaffLayout>
  );
}
