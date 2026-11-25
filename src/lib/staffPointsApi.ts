import axios from "axios";
import { apiClient } from "./apiClient";

export interface StaffWallet { userId: string; balance: string; version: string }
export interface StaffMovement {
  id: string; type: string; delta: string; balanceAfter: string; version: string;
  actorId: string | null; reason: string | null; createdAt: string;
}
export interface StaffMovements { data: StaffMovement[]; nextCursor: string | null }
export interface AdjustmentAttempt { key: string; delta: string; reason: string; retryAt?: number }

const path = (id: string) => `/billing/staff/users/${encodeURIComponent(id)}`;
const integer = (value: unknown): value is string => typeof value === "string" && /^-?\d+$/.test(value);
const unsigned = (value: unknown): value is string => typeof value === "string" && /^(0|[1-9]\d*)$/.test(value);

export async function getStaffWallet(id: string, signal?: AbortSignal): Promise<StaffWallet> {
  const { data } = await apiClient.get<{ data: StaffWallet }>(`${path(id)}/wallet`, { signal });
  if (data.data?.userId !== id || !unsigned(data.data.balance) || !unsigned(data.data.version)) throw new Error("Invalid wallet response");
  return data.data;
}

export async function getStaffMovements(id: string, cursor?: string, signal?: AbortSignal): Promise<StaffMovements> {
  const { data } = await apiClient.get<StaffMovements>(`${path(id)}/wallet/movements`, {
    params: { limit: 50, ...(cursor ? { cursor } : {}) }, signal,
  });
  if (!Array.isArray(data.data) || !(data.nextCursor === null || unsigned(data.nextCursor)) ||
    data.data.some(row => !row || typeof row.id !== "string" || !integer(row.delta) || !unsigned(row.balanceAfter) || !unsigned(row.version) || typeof row.type !== "string" || !(row.reason === null || typeof row.reason === "string") || !(row.actorId === null || typeof row.actorId === "string") || typeof row.createdAt !== "string" || !Number.isFinite(Date.parse(row.createdAt)))) throw new Error("Invalid movements response");
  return data;
}

export async function adjustStaffPoints(id: string, attempt: AdjustmentAttempt): Promise<void> {
  const { data } = await apiClient.post(`${path(id)}/point-adjustments`,
    { delta: attempt.delta, reason: attempt.reason },
    { headers: { "Idempotency-Key": attempt.key }, timeout: 15000 });
  if (data?.data?.userId !== id || data.data.delta !== attempt.delta || data.data.type !== "COMPENSATION" || data.data.balanceKind !== "AFTER_MOVEMENT" || typeof data.data.operationId !== "string") throw new Error("Unconfirmed adjustment response");
}

export function validateAdjustment(delta: string, reason: string): string | null {
  if (!/^-?[1-9]\d*$/.test(delta) || Math.abs(Number(delta)) > 50000) return "Ingresá un entero distinto de cero, entre -50.000 y 50.000.";
  if (!reason.trim() || reason.length > 500 || reason.includes("\0")) return "Ingresá un motivo de hasta 500 caracteres.";
  return null;
}

export function pointsFailure(error: unknown, readOnly = false): { message: string; definitive: boolean; retryAt: number } {
  const status = axios.isAxiosError(error) ? error.response?.status : undefined;
  const code = axios.isAxiosError(error) ? error.response?.data?.code : undefined;
  const closed = ["POINT_ADJUSTMENT_LIMIT_EXCEEDED", "SELF_POINT_ADJUSTMENT_FORBIDDEN", "POINT_ADJUSTMENT_USER_NOT_FOUND", "WALLET_INSUFFICIENT_FUNDS", "WALLET_BALANCE_OVERFLOW"];
  const messages: Record<number, string> = {
    400: "La solicitud no es válida. Revisá la cantidad y el motivo.",
    401: "La sesión venció. Volvé a iniciar sesión para continuar.",
    403: "No tenés autorización para realizar esta operación.",
    404: "El usuario destinatario no existe.",
    409: "El ajuste fue rechazado por un conflicto. No se confirmó un nuevo movimiento.",
    429: "Alcanzaste el límite de solicitudes. Esperá antes de reintentar.",
    503: "El servicio no está disponible. Intentá nuevamente más tarde.",
  };
  let retryAt = 0;
  if (axios.isAxiosError(error)) {
    const header = error.response?.headers?.["retry-after"];
    if (header != null) {
      const seconds = Number(header);
      retryAt = Number.isFinite(seconds) ? Date.now() + Math.max(0, seconds) * 1000 : Date.parse(String(header));
    }
  }
  return {
    message: code === "WALLET_INSUFFICIENT_FUNDS" ? "El usuario no tiene puntos suficientes para este ajuste." :
      code === "IDEMPOTENCY_KEY_REUSED" ? "La clave ya pertenece a otra operación. No se enviará un ajuste distinto con ella; contactá a soporte." :
      messages[status ?? 0] ?? (readOnly ? "Revisá la conexión y volvé a intentar; los datos anteriores no se reemplazaron." : "No pudimos confirmar el resultado. Conservamos la misma operación: verificá los datos o reintentá sin cambiar la clave."),
    definitive: closed.includes(code), retryAt: Number.isFinite(retryAt) ? retryAt : 0,
  };
}

export function attemptStorageKey(actorId: string, userId: string): string {
  return `staff-point-adjustment:${actorId}:${userId}`;
}

export function readAttempt(key: string): AdjustmentAttempt | null {
  const raw = sessionStorage.getItem(key);
  if (!raw) return null;
  const value = JSON.parse(raw) as AdjustmentAttempt;
  if (!value || typeof value.key !== "string" || !/^[0-9a-f-]{36}$/i.test(value.key) || typeof value.delta !== "string" || typeof value.reason !== "string" || validateAdjustment(value.delta, value.reason) || (value.retryAt !== undefined && !Number.isFinite(value.retryAt))) throw new Error("Invalid saved operation");
  return value;
}

export const formatPoints = (value: string) => BigInt(value).toLocaleString("es-AR");

export function saveAttempt(key: string, attempt: AdjustmentAttempt): void {
  const existing = readAttempt(key);
  if (existing && existing.key !== attempt.key) throw new Error("Another operation is pending");
  sessionStorage.setItem(key, JSON.stringify(attempt));
}

export function clearAttempt(key: string, operationKey: string): void {
  // A late response from a closed dialog must not erase a subsequent operation.
  if (readAttempt(key)?.key === operationKey) sessionStorage.removeItem(key);
}
