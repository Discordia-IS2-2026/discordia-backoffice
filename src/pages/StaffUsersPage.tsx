import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { createPortal } from "react-dom";
import axios from "axios";
import { Link } from "react-router-dom";

import { StaffLayout } from "../components/StaffLayout";
import { DataRefresh } from "../components/DataRefresh";
import { LoadingStatus } from "../components/LoadingStatus";
import { Spinner } from "../components/Spinner";
import { StaffPointsDialog } from "../components/StaffPointsDialog";
import { useManualRefresh } from "../hooks/useManualRefresh";
import { apiClient } from "../lib/apiClient";
import { useAuth } from "../lib/authContext";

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

function OwnAccountIndicator({ userId }: { userId: string }) {
  const [position, setPosition] = useState<{ left: number; top: number; below: boolean } | null>(null);
  const open = (element: HTMLElement) => {
    const rect = element.getBoundingClientRect();
    setPosition({
      left: Math.max(8, Math.min(rect.right - 240, window.innerWidth - 248)),
      top: rect.top > 100 ? rect.top - 4 : rect.bottom + 4,
      below: rect.top <= 100,
    });
  };
  const isOpen = position !== null;
  useEffect(() => {
    if (!isOpen) return;
    const close = () => setPosition(null);
    window.addEventListener("scroll", close, true);
    window.addEventListener("resize", close);
    return () => {
      window.removeEventListener("scroll", close, true);
      window.removeEventListener("resize", close);
    };
  }, [isOpen]);

  return (
    <span
      className="staff-users-own-account"
      tabIndex={0}
      aria-describedby={`own-account-${userId}`}
      onMouseEnter={(event) => open(event.currentTarget)}
      onMouseLeave={() => setPosition(null)}
      onFocus={(event) => open(event.currentTarget)}
      onBlur={() => setPosition(null)}
      onKeyDown={(event) => { if (event.key === "Escape") setPosition(null); }}
    >
      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true" focusable="false">
        <rect x="5" y="10" width="14" height="11" rx="2" />
        <path d="M8 10V7a4 4 0 0 1 8 0v3" />
      </svg>
      Cuenta propia
      {createPortal(
        <span
          id={`own-account-${userId}`}
          role="tooltip"
          className="staff-users-own-tooltip"
          hidden={!position}
          style={position ? { left: position.left, top: position.top, transform: position.below ? undefined : "translateY(-100%)" } : undefined}
        >
          No puedes suspender tu propia cuenta ni modificar tus propios puntos
        </span>,
        document.body,
      )}
    </span>
  );
}

function errorMessage(caught: unknown): string {
  if (axios.isAxiosError(caught)) {
    if (caught.response?.status === 403) {
      return "No tienes permiso para ver el listado de usuarios.";
    }
    const detail = (caught.response?.data as { detail?: string } | undefined)
      ?.detail;
    if (detail) return detail;
  }
  return "No se pudo cargar el listado de usuarios.";
}

function suspendErrorMessage(caught: unknown): string {
  if (axios.isAxiosError(caught)) {
    const detail = (caught.response?.data as { detail?: string } | undefined)
      ?.detail;
    if (detail) return detail;
    if (caught.response?.status === 403) {
      return "No tienes permiso para suspender cuentas.";
    }
  }
  return "No se pudo suspender la cuenta.";
}

function reactivateErrorMessage(caught: unknown): string {
  if (axios.isAxiosError(caught)) {
    const detail = (caught.response?.data as { detail?: string } | undefined)
      ?.detail;
    if (detail) return detail;
    if (caught.response?.status === 403) {
      return "No tienes permiso para reactivar cuentas.";
    }
  }
  return "No se pudo reactivar la cuenta.";
}

function filterParams(
  filters: Filters,
  cursor?: string | null,
): Record<string, string | number> {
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

  const { user: currentStaff } = useAuth();
  const [pointsTarget, setPointsTarget] = useState<{
    user: AdminUser;
    actorId: string;
  } | null>(null);
  const [suspendTarget, setSuspendTarget] = useState<AdminUser | null>(null);
  const [reason, setReason] = useState("");
  const [isSuspending, setIsSuspending] = useState(false);
  const [suspendError, setSuspendError] = useState<string | null>(null);
  const [reactivateTarget, setReactivateTarget] = useState<AdminUser | null>(
    null,
  );
  const [isReactivating, setIsReactivating] = useState(false);
  const [reactivateError, setReactivateError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const loadedPages = useRef(1);
  const currentFilters = useRef(filters);
  currentFilters.current = filters;

  const updates = useManualRefresh(
    async (signal) => {
      let cursor: string | null = null;
      let rows: AdminUser[] = [];
      let count = 0;
      for (let page = 0; page < loadedPages.current; page++) {
        const { data }: { data: AdminUsersPage } =
          await apiClient.get<AdminUsersPage>("/admin/users", {
            params: filterParams(filters, cursor),
            signal,
          });
        rows = rows.concat(data.data);
        cursor = data.nextCursor;
        count = data.total;
        if (!cursor) break;
      }
      if (signal.aborted) return;
      setUsers([...new Map(rows.map((row) => [row.id, row])).values()]);
      setNextCursor(cursor);
      setTotal(count);
      setError(null);
      setLoadMoreError(null);
    },
    {
      paused:
        isLoading ||
        isLoadingMore ||
        isSuspending ||
        isReactivating ||
        !!suspendTarget ||
        !!reactivateTarget ||
        !!pointsTarget,
      resetKey: JSON.stringify(filters),
    },
  );

  useEffect(() => {
    const controller = new AbortController();
    setIsLoading(true);
    setError(null);
    setLoadMoreError(null);
    loadedPages.current = 1;

    apiClient
      .get<AdminUsersPage>("/admin/users", {
        params: filterParams(filters),
        signal: controller.signal,
      })
      .then(({ data }) => {
        if (controller.signal.aborted) return;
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
    const requestedFilters = filters;
    try {
      const { data } = await apiClient.get<AdminUsersPage>("/admin/users", {
        params: filterParams(filters, nextCursor),
      });
      if (currentFilters.current !== requestedFilters) return;
      loadedPages.current += 1;
      setUsers((current) => {
        const known = new Set(current.map((user) => user.id));
        return [...current, ...data.data.filter((user) => !known.has(user.id))];
      });
      setNextCursor(data.nextCursor);
    } catch (caught) {
      if (currentFilters.current === requestedFilters)
        setLoadMoreError(errorMessage(caught));
    } finally {
      setIsLoadingMore(false);
    }
  };

  const canSuspend = (row: AdminUser) =>
    row.status === "active" &&
    row.role !== "staff" &&
    row.id !== currentStaff?.id;

  const canAdjustPoints = (row: AdminUser) =>
    currentStaff?.rol === "staff" &&
    row.id.toLowerCase() !== currentStaff.id.toLowerCase();

  const openSuspend = (row: AdminUser) => {
    setSuspendTarget(row);
    setReason("");
    setSuspendError(null);
    setNotice(null);
  };

  const closeSuspend = () => {
    if (isSuspending) return;
    setSuspendTarget(null);
    setReason("");
    setSuspendError(null);
  };

  const submitSuspend = async (event: FormEvent) => {
    event.preventDefault();
    if (!suspendTarget) return;

    const trimmedReason = reason.trim();
    if (!trimmedReason) {
      setSuspendError("El motivo es obligatorio.");
      return;
    }

    setIsSuspending(true);
    setSuspendError(null);
    try {
      await apiClient.post(`/admin/users/${suspendTarget.id}/suspend`, {
        reason: trimmedReason,
      });
      setUsers((current) =>
        current.map((row) =>
          row.id === suspendTarget.id
            ? { ...row, status: "suspended" as const }
            : row,
        ),
      );
      setNotice(`La cuenta de ${suspendTarget.name} quedó suspendida.`);
      setSuspendTarget(null);
      setReason("");
    } catch (caught) {
      setSuspendError(suspendErrorMessage(caught));
    } finally {
      setIsSuspending(false);
    }
  };

  const openReactivate = (row: AdminUser) => {
    setReactivateTarget(row);
    setReactivateError(null);
    setNotice(null);
  };

  const closeReactivate = () => {
    if (isReactivating) return;
    setReactivateTarget(null);
    setReactivateError(null);
  };

  const submitReactivate = async (event: FormEvent) => {
    event.preventDefault();
    if (!reactivateTarget) return;

    setIsReactivating(true);
    setReactivateError(null);
    try {
      await apiClient.post(`/admin/users/${reactivateTarget.id}/reactivate`);
      setUsers((current) =>
        current.map((row) =>
          row.id === reactivateTarget.id
            ? { ...row, status: "active" as const }
            : row,
        ),
      );
      setNotice(`La cuenta de ${reactivateTarget.name} fue reactivada.`);
      setReactivateTarget(null);
    } catch (caught) {
      setReactivateError(reactivateErrorMessage(caught));
    } finally {
      setIsReactivating(false);
    }
  };

  return (
    <StaffLayout wide>
      <DataRefresh updates={updates} />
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
            <span>Buscar por correo electrónico o nombre</span>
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
                setFilters((current) => ({
                  ...current,
                  status: event.target.value,
                }))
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
            {total === 1
              ? "1 usuario encontrado"
              : `${total} usuarios encontrados`}
          </p>
        )}

        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}

        {notice && (
          <p aria-live="polite" className="form-success">
            {notice}
          </p>
        )}

        {isLoading && <LoadingStatus>Cargando usuarios…</LoadingStatus>}

        {!isLoading && !error && users.length === 0 && (
          <p className="staff-users-empty">No se encontraron usuarios.</p>
        )}

        {!isLoading && users.length > 0 && (
          <div className="staff-users-table-scroll">
            <table aria-busy={isLoadingMore} className="staff-users-table staff-users-list">
              <colgroup>
                <col className="staff-users-col-name" />
                <col />
                <col className="staff-users-col-role" />
                <col className="staff-users-col-status" />
                <col className="staff-users-col-date" />
                <col className="staff-users-col-actions" />
              </colgroup>
              <thead>
                <tr>
                  <th scope="col">Nombre</th>
                  <th scope="col">Correo electrónico</th>
                  <th scope="col">Rol</th>
                  <th scope="col">Estado</th>
                  <th scope="col">Registrado</th>
                  <th scope="col">Acciones</th>
                </tr>
              </thead>
              <tbody>
                {users.map((user) => (
                  <tr key={user.id}>
                    <td title={user.id}>
                      <Link
                        className="staff-users-truncate"
                        title={user.name}
                        to={`/staff/users/${encodeURIComponent(user.id)}/dossier`}
                      >
                        {user.name}
                      </Link>
                    </td>
                    <td><span className="staff-users-truncate" title={user.email}>{user.email}</span></td>
                    <td>
                      <span
                        className={`staff-role ${
                          user.role === "staff"
                            ? "staff-role-staff"
                            : "staff-role-user"
                        }`}
                      >
                        {user.role === "staff" ? "Moderador" : "Usuario"}
                      </span>
                    </td>
                    <td>
                      <span
                        className={`staff-status ${
                          user.status === "active"
                            ? "staff-status-ok"
                            : "staff-status-fail"
                        }`}
                      >
                        <span aria-hidden="true" className="staff-status-dot" />
                        {user.status === "active" ? "Activo" : "Suspendido"}
                      </span>
                    </td>
                    <td>{dateFormatter.format(new Date(user.created_at))}</td>
                    <td className="staff-users-actions-cell">
                      <div className="staff-actions staff-users-actions">
                        {user.id.toLowerCase() === currentStaff?.id.toLowerCase() ? (
                          <OwnAccountIndicator userId={user.id} />
                        ) : (
                          <>
                            {canSuspend(user) ? (
                              <button
                                className="secondary-button staff-users-suspend"
                                onClick={() => openSuspend(user)}
                                type="button"
                              >
                                Suspender
                              </button>
                            ) : user.status === "suspended" ? (
                              <button
                                className="secondary-button staff-users-reactivate"
                                onClick={() => openReactivate(user)}
                                type="button"
                              >
                                Reactivar
                              </button>
                            ) : !canAdjustPoints(user) ? (
                              <span
                                className="staff-users-no-action"
                                aria-hidden="true"
                              >
                                —
                              </span>
                            ) : null}
                            {currentStaff && canAdjustPoints(user) && (
                              <button
                                className="secondary-button staff-users-suspend"
                                type="button"
                                onClick={() =>
                                  setPointsTarget({
                                    user,
                                    actorId: currentStaff.id,
                                  })
                                }
                              >
                                Ajustar puntos
                              </button>
                            )}
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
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
            {isLoadingMore && <Spinner />}
            {isLoadingMore ? "Cargando…" : "Cargar más"}
          </button>
        )}
      </section>

      {pointsTarget &&
        currentStaff?.rol === "staff" &&
        pointsTarget.actorId === currentStaff.id && (
          <StaffPointsDialog
            key={`${currentStaff.id}:${pointsTarget.user.id}`}
            actorId={currentStaff.id}
            actorName={currentStaff.name}
            user={pointsTarget.user}
            onClose={() => setPointsTarget(null)}
          />
        )}

      {suspendTarget && (
        <div className="staff-modal-overlay" role="presentation">
          <div
            aria-labelledby="suspend-modal-title"
            aria-modal="true"
            className="staff-modal"
            role="dialog"
          >
            <h2 id="suspend-modal-title">Suspender cuenta</h2>
            <p className="staff-modal-subtitle">
              Vas a suspender a <strong>{suspendTarget.name}</strong> (
              {suspendTarget.email}). No podrá iniciar sesión y se cerrarán
              todas sus sesiones activas.
            </p>

            <form onSubmit={submitSuspend}>
              <label className="staff-modal-field">
                <span>Motivo de la suspensión</span>
                <textarea
                  autoFocus
                  disabled={isSuspending}
                  maxLength={500}
                  onChange={(event) => setReason(event.target.value)}
                  placeholder="Describe la violación de los términos de la plataforma"
                  rows={4}
                  value={reason}
                />
              </label>

              {suspendError && (
                <p className="form-error" role="alert">
                  {suspendError}
                </p>
              )}

              <div className="staff-modal-actions">
                <button
                  className="secondary-button"
                  disabled={isSuspending}
                  onClick={closeSuspend}
                  type="button"
                >
                  Cancelar
                </button>
                <button
                  className="danger-button"
                  disabled={isSuspending}
                  type="submit"
                >
                  {isSuspending && <Spinner />}
                  {isSuspending ? "Suspendiendo…" : "Confirmar suspensión"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {reactivateTarget && (
        <div className="staff-modal-overlay" role="presentation">
          <div
            aria-labelledby="reactivate-modal-title"
            aria-modal="true"
            className="staff-modal"
            role="dialog"
          >
            <h2 id="reactivate-modal-title">Reactivar cuenta</h2>
            <p className="staff-modal-subtitle">
              Vas a reactivar a <strong>{reactivateTarget.name}</strong> (
              {reactivateTarget.email}). Podrá volver a iniciar sesión y su
              perfil será visible nuevamente.
            </p>

            <form onSubmit={submitReactivate}>
              {reactivateError && (
                <p className="form-error" role="alert">
                  {reactivateError}
                </p>
              )}

              <div className="staff-modal-actions">
                <button
                  className="secondary-button"
                  disabled={isReactivating}
                  onClick={closeReactivate}
                  type="button"
                >
                  Cancelar
                </button>
                <button
                  className="primary-button"
                  disabled={isReactivating}
                  type="submit"
                >
                  {isReactivating && <Spinner />}
                  {isReactivating ? "Reactivando…" : "Confirmar reactivación"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </StaffLayout>
  );
}
