import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { StaffLayout } from "../components/StaffLayout";
import { DataRefresh } from "../components/DataRefresh";
import { Spinner } from "../components/Spinner";
import { useManualRefresh } from "../hooks/useManualRefresh";
import { useAuth } from "../lib/authContext";
import { apiClient } from "../lib/apiClient";

export function StaffHomePage() {
  const { user } = useAuth();
  const [gatewayOk, setGatewayOk] = useState<boolean | null>(null);
  const [profile, setProfile] = useState<{
    name: string;
    email: string;
  } | null>(null);
  const sessionUser = profile ?? user;
  const updates = useManualRefresh(
    async (signal) => {
      try {
        const [, response] = await Promise.all([
          apiClient.get("/admin/ping", { signal }),
          apiClient.get<{ name: string; email: string }>("/users/me", {
            signal,
          }),
        ]);
        if (signal.aborted) return;
        setGatewayOk(true);
        if (response.data.name) setProfile(response.data);
      } catch (caught) {
        if (!signal.aborted) setGatewayOk(false);
        throw caught;
      }
    },
    { paused: gatewayOk === null },
  );

  // Confirma que el Gateway realmente exige rol staff para esta ruta,
  // no solo que el frontend lo "aparente".
  useEffect(() => {
    apiClient
      .get("/admin/ping")
      .then(() => setGatewayOk(true))
      .catch(() => setGatewayOk(false));
  }, []);

  const statusClass =
    gatewayOk === null
      ? "staff-status-pending"
      : gatewayOk
        ? "staff-status-ok"
        : "staff-status-fail";
  const statusText =
    gatewayOk === null ? "verificando..." : gatewayOk ? "OK" : "denegado";

  return (
    <StaffLayout>
      <DataRefresh updates={updates} />
      <section className="staff-card">
        <h2>Sesión actual</h2>
        <p className="field-help" style={{ margin: 0 }}>
          Ingresaste como <strong>{sessionUser?.name}</strong> (
          {sessionUser?.email})
        </p>
      </section>

      <section className="staff-card">
        <h2>Acceso administrativo al Gateway</h2>
        <span className={`staff-status ${statusClass}`}>
          {gatewayOk === null ? (
            <Spinner />
          ) : (
            <span className="staff-status-dot" aria-hidden="true" />
          )}
          {statusText}
        </span>
      </section>

      <section className="staff-card">
        <h2>Herramientas</h2>
        <ul className="staff-todo-list">
          <li>
            <Link to="/staff/users">
              Usuarios: listado, suspensión y reactivación
            </Link>
          </li>
          <li>
            <Link to="/staff/servers">
              Servidores: listado, suspensión y reactivación
            </Link>
          </li>
          <li>
            <Link to="/staff/metrics">Métricas globales de la plataforma</Link>
          </li>
          <li>
            <Link to="/staff/incidents">
              Incidentes: publicación, resolución e historial
            </Link>
          </li>
        </ul>
      </section>
    </StaffLayout>
  );
}
