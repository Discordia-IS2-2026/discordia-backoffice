import { ReactNode } from "react";
import { NavLink } from "react-router-dom";
import { useAuth } from "../lib/authContext";

export function StaffLayout({ children, wide = false }: { children: ReactNode; wide?: boolean }) {
  const { logout } = useAuth();

  return (
    <div className="staff-shell">
      <header className="staff-topbar">
        <div className="staff-topbar-left">
          <h1>Discordia — Panel de moderación</h1>
          <nav className="staff-nav" aria-label="Secciones del panel">
            <NavLink to="/staff" end>
              Inicio
            </NavLink>
            <NavLink to="/staff/users">Usuarios</NavLink>
            <NavLink to="/staff/servers">Servidores</NavLink>
            <NavLink to="/staff/metrics">Métricas</NavLink>
            <NavLink to="/staff/incidents">Incidentes</NavLink>
          </nav>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <span className="staff-badge">⚑ Moderador</span>
          <button className="secondary-button" onClick={logout} type="button">
            Cerrar sesión
          </button>
        </div>
      </header>

      <main className={wide ? "staff-content staff-content-wide" : "staff-content"}>{children}</main>
    </div>
  );
}
