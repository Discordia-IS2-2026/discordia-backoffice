import { useEffect, useRef, useState } from "react";
import {
  adjustStaffPoints, attemptStorageKey, clearAttempt, formatPoints, getStaffMovements, getStaffWallet,
  pointsFailure, readAttempt, saveAttempt, validateAdjustment,
} from "../lib/staffPointsApi";
import type { AdjustmentAttempt, StaffMovements, StaffWallet } from "../lib/staffPointsApi";

interface Props { actorId: string; user: { id: string; name: string; email: string }; onClose: () => void }
const movementNames: Record<string, string> = {
  POINT_PURCHASE: "Compra de puntos", BOOST_PURCHASE: "Compra de boost", EMOJI_PURCHASE: "Compra de emoji",
  PREMIUM_REWARD: "Recompensa Premium", COMPENSATION: "Ajuste administrativo",
};

export function StaffPointsDialog({ actorId, user, onClose }: Props) {
  const storageKey = attemptStorageKey(actorId, user.id);
  const [restored] = useState(() => {
    try { return { attempt: readAttempt(storageKey), error: "" }; }
    catch { return { attempt: null, error: "No pudimos leer la operación guardada. No se enviarán ajustes; recuperá el almacenamiento de esta pestaña antes de continuar." }; }
  });
  const [attempt, setAttempt] = useState<AdjustmentAttempt | null>(restored.attempt);
  const [delta, setDelta] = useState(restored.attempt?.delta ?? "");
  const [reason, setReason] = useState(restored.attempt?.reason ?? "");
  const [review, setReview] = useState(false);
  const [wallet, setWallet] = useState<StaffWallet | null>(null);
  const [movements, setMovements] = useState<StaffMovements | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(restored.attempt ? "Hay un ajuste sin resultado confirmado. Reintentá la misma operación para recuperar su resultado; consultar el saldo no confirma este ajuste." : "");
  const [loadError, setLoadError] = useState("");
  const [notice, setNotice] = useState("");
  const [queryRetryAt, setQueryRetryAt] = useState(0);
  const [now, setNow] = useState(Date.now());
  const alive = useRef(true);
  const posting = useRef(false);
  const fetching = useRef(false);
  const morePending = useRef(false);
  const generation = useRef(0);
  const controller = useRef<AbortController>();
  const dialog = useRef<HTMLDivElement>(null);
  const cooldown = Math.max(0, Math.ceil(((attempt?.retryAt ?? 0) - now) / 1000));
  const queryCooldown = Math.max(0, Math.ceil((queryRetryAt - now) / 1000));
  const self = actorId.toLowerCase() === user.id.toLowerCase();

  async function refresh() {
    if (fetching.current || posting.current || queryRetryAt > Date.now()) return;
    fetching.current = true;
    const seq = ++generation.current;
    controller.current?.abort();
    const request = new AbortController();
    controller.current = request;
    setLoading(true);
    setLoadError("");
    try {
      const [nextWallet, nextMovements] = await Promise.all([
        getStaffWallet(user.id, request.signal), getStaffMovements(user.id, undefined, request.signal),
      ]);
      if (alive.current && seq === generation.current) { setWallet(nextWallet); setMovements(nextMovements); }
    } catch (caught) {
      if (alive.current && seq === generation.current) {
        const failure = pointsFailure(caught, true);
        setQueryRetryAt(failure.retryAt);
        setLoadError(`No pudimos actualizar saldo e historial. ${failure.message}`);
      }
    } finally {
      if (seq === generation.current) {
        fetching.current = false;
        if (alive.current) setLoading(false);
      }
    }
  }

  useEffect(() => {
    alive.current = true;
    void refresh();
    return () => { alive.current = false; generation.current++; fetching.current = false; controller.current?.abort(); };
    // The parent keys this dialog by authenticated actor and recipient.
  }, []);

  useEffect(() => {
    const until = Math.max(attempt?.retryAt ?? 0, queryRetryAt);
    if (!until) return;
    setNow(Date.now());
    if (until <= Date.now()) return;
    const timer = window.setInterval(() => {
      setNow(Date.now());
      if (Date.now() >= until) window.clearInterval(timer);
    }, 500);
    return () => window.clearInterval(timer);
  }, [attempt?.retryAt, queryRetryAt]);

  useEffect(() => {
    const previous = document.activeElement;
    dialog.current?.focus();
    return () => { if (previous instanceof HTMLElement) previous.focus(); };
  }, []);

  async function loadMore() {
    if (!movements?.nextCursor || morePending.current || fetching.current || posting.current || queryRetryAt > Date.now()) return;
    morePending.current = true;
    setLoadingMore(true);
    const seq = generation.current;
    try {
      const page = await getStaffMovements(user.id, movements.nextCursor);
      if (alive.current && seq === generation.current) setMovements(current => current && ({
        data: [...current.data, ...page.data.filter(row => !current.data.some(old => old.id === row.id))], nextCursor: page.nextCursor,
      }));
    } catch (caught) {
      if (alive.current && seq === generation.current) {
        const failure = pointsFailure(caught, true);
        setQueryRetryAt(failure.retryAt); setLoadError(failure.message);
      }
    } finally { morePending.current = false; if (alive.current) setLoadingMore(false); }
  }

  async function submit() {
    if (posting.current || fetching.current || self || restored.error || cooldown > 0) return;
    const invalid = validateAdjustment(delta, reason);
    if (invalid) { setError(invalid); return; }
    posting.current = true;
    setBusy(true);
    setError("");
    let operation: AdjustmentAttempt;
    try {
      operation = attempt ?? { key: crypto.randomUUID(), delta, reason: reason.trim() };
      // Persist before dispatch: a timeout, refresh or closed dialog must retain this key and body.
      saveAttempt(storageKey, operation);
      setAttempt(operation);
    } catch {
      setError("No pudimos guardar la operación en esta pestaña. No se envió el ajuste.");
      posting.current = false; setBusy(false); return;
    }
    let succeeded = false;
    try {
      await adjustStaffPoints(user.id, { key: operation.key, delta: operation.delta, reason: operation.reason });
      succeeded = true;
      clearAttempt(storageKey, operation.key);
      if (alive.current) {
        setAttempt(null); setReview(false); setDelta(""); setReason("");
        setNotice("Ajuste confirmado. El saldo y el historial se consultan nuevamente en Billing.");
      }
    } catch (caught) {
      const failure = pointsFailure(caught);
      try {
        if (failure.definitive) clearAttempt(storageKey, operation.key);
        else {
          operation = { ...operation, retryAt: failure.retryAt };
          saveAttempt(storageKey, operation);
        }
        if (alive.current) setAttempt(failure.definitive ? null : operation);
      } catch { /* Retain the in-memory attempt; retrying its key remains safe. */ }
      if (alive.current) { setError(failure.message); setReview(false); }
    } finally {
      posting.current = false;
      if (alive.current) setBusy(false);
    }
    if (succeeded && alive.current) await refresh();
  }

  const locked = busy || !!attempt || !!restored.error || self;
  return (
    <div className="staff-modal-overlay" role="presentation">
      <div ref={dialog} tabIndex={-1} className="staff-modal staff-points-modal" role="dialog" aria-modal="true" aria-labelledby="staff-points-title"
        onKeyDown={event => {
          if (event.key === "Escape") { event.stopPropagation(); if (!posting.current) onClose(); }
          if (event.key === "Tab") {
            const controls = dialog.current?.querySelectorAll<HTMLElement>('button:not(:disabled), input:not(:disabled), textarea:not(:disabled)');
            if (!controls?.length) { event.preventDefault(); return; }
            const first = controls[0], last = controls[controls.length - 1];
            if (event.shiftKey && (document.activeElement === first || document.activeElement === dialog.current)) { event.preventDefault(); last.focus(); }
            else if (!event.shiftKey && (document.activeElement === last || document.activeElement === dialog.current)) { event.preventDefault(); first.focus(); }
          }
        }}>
        <h2 id="staff-points-title">Ajustar puntos</h2>
        <p className="staff-modal-subtitle"><strong>{user.name}</strong> · {user.email}</p>
        <section aria-label="Saldo e historial">
          <p aria-live="polite">Saldo {loadError ? "consultado anteriormente" : "actual"}: <strong>{wallet ? `${formatPoints(wallet.balance)} puntos` : "Sin consultar"}</strong></p>
          <button className="secondary-button" type="button" disabled={loading || busy || queryCooldown > 0} onClick={() => void refresh()}>Actualizar saldo e historial{queryCooldown > 0 ? ` (en ${queryCooldown} s)` : ""}</button>
          {loading && <p role="status">Consultando Billing…</p>}
          {loadError && <p className="form-error" role="alert">{loadError}</p>}
          {movements && <>
            <h3>Movimientos</h3>
            {!movements.data.length ? <p className="staff-muted">Sin movimientos.</p> : <div className="staff-users-table-scroll">
              <table className="staff-users-table"><thead><tr><th>Fecha</th><th>Movimiento</th><th>Puntos</th><th>Saldo posterior</th><th>Motivo / responsable</th></tr></thead>
                <tbody>{movements.data.map(row => <tr key={row.id}>
                  <td>{new Date(row.createdAt).toLocaleString("es-AR")}</td><td>{movementNames[row.type] ?? "Movimiento de puntos"}</td>
                  <td>{BigInt(row.delta) > 0 ? "+" : ""}{formatPoints(row.delta)}</td><td>{formatPoints(row.balanceAfter)}</td>
                  <td>{row.reason ?? "—"}{row.actorId && <small className="staff-points-actor">Responsable: {row.actorId}</small>}</td>
                </tr>)}</tbody></table>
            </div>}
            {movements.nextCursor && <button className="secondary-button" disabled={loading || loadingMore || busy || queryCooldown > 0} onClick={() => void loadMore()} type="button">{loadingMore ? "Cargando…" : "Cargar más movimientos"}</button>}
          </>}
        </section>
        <section className="staff-points-adjustment" aria-label="Nuevo ajuste">
          {self && <p role="alert">No podés ajustar tu propio saldo.</p>}
          {restored.error && <p className="form-error" role="alert">{restored.error}</p>}
          {notice && <p className="form-success" role="status">{notice}</p>}
          <form onSubmit={event => {
            event.preventDefault();
            const invalid = validateAdjustment(delta, reason);
            if (invalid) { setError(invalid); return; }
            setError(""); setNotice(""); setReview(true);
          }}>
            <label className="staff-modal-field">Cantidad de puntos
              <input value={delta} disabled={locked || review} inputMode="text" onChange={event => setDelta(event.target.value)} placeholder="100 o -100" />
            </label>
            <p className="staff-muted">Positivo para agregar, negativo para quitar. Máximo 50.000 por operación.</p>
            <label className="staff-modal-field">Motivo
              <textarea value={reason} disabled={locked || review} maxLength={500} rows={3} onChange={event => setReason(event.target.value)} />
            </label>
            {review && !attempt && <div className="staff-points-confirmation" role="group" aria-label="Confirmar ajuste">
              <h3>Confirmar ajuste</h3>
              <p>Usuario: <strong>{user.name}</strong> ({user.email})</p>
              <p><strong>{delta.startsWith("-") ? "Quitar" : "Agregar"} {formatPoints(delta.replace(/^-/, ""))} puntos</strong></p>
              <p>Motivo: {reason.trim()}</p>
              <button type="button" className="secondary-button" disabled={busy} onClick={() => setReview(false)}>Volver a editar</button>
              <button type="button" className="danger-button" disabled={busy || loading || self || !!restored.error} onClick={() => void submit()}>Confirmar ajuste</button>
            </div>}
            {!review && !attempt && <button type="submit" className="primary-button" disabled={locked || loading || !wallet}>Revisar ajuste</button>}
          </form>
          {error && <p className="form-error" role="alert">{error}</p>}
          {attempt && <>
            <p className="staff-muted">Operación conservada: {attempt.delta} puntos. Motivo: {attempt.reason}. Reintentar utiliza la misma clave, sin duplicar un ajuste confirmado.</p>
            <button type="button" className="primary-button" disabled={busy || loading || cooldown > 0 || self || !!restored.error} onClick={() => void submit()}>
              {busy ? "Procesando…" : cooldown > 0 ? `Reintentar en ${cooldown} s` : "Reintentar misma operación"}
            </button>
          </>}
        </section>
        <div className="staff-modal-actions"><button className="secondary-button" type="button" disabled={busy} onClick={() => { if (!posting.current) onClose(); }}>Cerrar</button></div>
      </div>
    </div>
  );
}
