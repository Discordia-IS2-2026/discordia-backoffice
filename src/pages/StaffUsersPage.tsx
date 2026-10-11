import { useEffect, useState } from "react";
import axios from "axios";

import { apiClient } from "../lib/apiClient";

interface AdminUser {
  id: string;
  name: string;
  email: string;
  role: string;
  status: "active" | "suspended";
  created_at: string;
}

interface AdminUsersPage {
  data: AdminUser[];
  nextCursor: string | null;
  total: number;
}

interface Filters {
  q: string;
  status: string;
}

const PAGE_SIZE = 25;
const dateFormatter = new Intl.DateTimeFormat("es-AR", { dateStyle: "medium" });

function errorMessage(caught: unknown): string {
  if (axios.isAxiosError(caught)) {
    if (caught.response?.status === 403) {
      return "No tenés permiso para ver el listado de usuarios.";
    }
    const detail = (caught.response?.data as { detail?: string } | undefined)?.detail;
    if (detail) return detail;
  }
  return "No se pudo cargar el listado de usuarios.";
}

function filterParams(filters: Filters, cursor?: string | null): Record<string, string | number> {
  const params: Record<string, string | number> = { limit: PAGE_SIZE };
  if (filters.q) params.q = filters.q;
  if (filters.status) params.status = filters.status;
  if (cursor) params.cursor = cursor;
  return params;
}

export function StaffUsersPage() {
  const [searchInput, setSearchInput] = useState("");
  const [filters, setFilters] = useState<Filters>({ q: "", status: "" });
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [total, setTotal] = useState<number | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loadMoreError, setLoadMoreError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    setIsLoading(true);
    setError(null);
    setLoadMoreError(null);

    apiClient
      .get<AdminUsersPage>("/admin/users", {
        params: filterParams(filters),
        signal: controller.signal,
      })
      .then(({ data }) => {
        setUsers(data.data);
        setNextCursor(data.nextCursor);
        setTotal(data.total);
      })
      .catch((caught) => {
        if (controller.signal.aborted) return;
        setUsers([]);
        setNextCursor(null);
        setTotal(null);
        setError(errorMessage(caught));
      })
      .finally(() => {
        if (!controller.signal.aborted) setIsLoading(false);
      });

    return () => controller.abort();
  }, [filters]);

  const loadMore = async () => {
    if (!nextCursor || isLoadingMore) return;
    setIsLoadingMore(true);
    setLoadMoreError(null);
    try {
      const { data } = await apiClient.get<AdminUsersPage>("/admin/users", {
        params: filterParams(filters, nextCursor),
      });
      setUsers((current) => {
        const known = new Set(current.map((user) => user.id));
        return [...current, ...data.data.filter((user) => !known.has(user.id))];
      });
      setNextCursor(data.nextCursor);
    } catch (caught) {
      setLoadMoreError(errorMessage(caught));
    } finally {
      setIsLoadingMore(false);
    }
  };

  return (
    <div className="staff-shell">
      <header className="staff-topbar">
        <h1>Discordia — Panel de staff</h1>
        <span className="staff-badge">⚑ staff</span>
      </header>

      <main className="staff-content staff-content-wide">
        <section className="staff-card">
          <h2>Usuarios de la plataforma</h2>

          <form
            className="staff-users-toolbar"
            onSubmit={(event) => {
              event.preventDefault();
              setFilters((current) => ({ ...current, q: searchInput.trim() }));
            }}
          >
            <label className="staff-users-search">
              <span>Buscar por email o nombre</span>
              <input
                onChange={(event) => setSearchInput(event.target.value)}
                placeholder="ana@discordia.com"
                type="search"
                value={searchInput}
              />
            </label>
            <label className="staff-users-status">
              <span>Estado</span>
              <select
                onChange={(event) =>
                  setFilters((current) => ({ ...current, status: event.target.value }))
                }
                value={filters.status}
              >
                <option value="">Todos</option>
                <option value="active">Activos</option>
                <option value="suspended">Suspendidos</option>
              </select>
            </label>
            <button className="primary-button staff-users-submit" type="submit">
              Buscar
            </button>
          </form>

          {total !== null && !error && (
            <p aria-live="polite" className="staff-users-meta">
              {total === 1 ? "1 usuario encontrado" : `${total} usuarios encontrados`}
            </p>
          )}

          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}

          {isLoading && (
            <p aria-live="polite" className="staff-users-meta">
              Cargando usuarios...
            </p>
          )}

          {!isLoading && !error && users.length === 0 && (
            <p className="staff-users-empty">No se encontraron usuarios.</p>
          )}

          {!isLoading && users.length > 0 && (
            <table aria-busy={isLoadingMore} className="staff-users-table">
              <thead>
                <tr>
                  <th scope="col">Nombre</th>
                  <th scope="col">Email</th>
                  <th scope="col">Rol</th>
                  <th scope="col">Estado</th>
                  <th scope="col">Registrado</th>
                </tr>
              </thead>
              <tbody>
                {users.map((user) => (
                  <tr key={user.id}>
                    <td title={user.id}>{user.name}</td>
                    <td>{user.email}</td>
                    <td>
                      <span
                        className={`staff-role ${
                          user.role === "staff" ? "staff-role-staff" : "staff-role-user"
                        }`}
                      >
                        {user.role === "staff" ? "Staff" : "Usuario"}
                      </span>
                    </td>
                    <td>
                      <span
                        className={`staff-status ${
                          user.status === "active" ? "staff-status-ok" : "staff-status-fail"
                        }`}
                      >
                        <span aria-hidden="true" className="staff-status-dot" />
                        {user.status === "active" ? "Activo" : "Suspendido"}
                      </span>
                    </td>
                    <td>{dateFormatter.format(new Date(user.created_at))}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {loadMoreError && (
            <p className="form-error" role="alert">
              {loadMoreError}
            </p>
          )}

          {nextCursor && !isLoading && !error && (
            <button
              className="secondary-button staff-users-load-more"
              disabled={isLoadingMore}
              onClick={() => void loadMore()}
              type="button"
            >
              {isLoadingMore ? "Cargando..." : "Cargar más"}
            </button>
          )}
        </section>
      </main>
    </div>
  );
}
