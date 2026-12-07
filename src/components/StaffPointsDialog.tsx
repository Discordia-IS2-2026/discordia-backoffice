import { useEffect, useRef, useState } from "react";
import {
  adjustStaffPoints, attemptStorageKey, clearAttempt, formatPoints, getStaffMovements, getStaffWallet,
  pointsFailure, readAttempt, saveAttempt, validateAdjustment,
} from "../lib/staffPointsApi";
import type { AdjustmentAttempt, StaffMovements, StaffWallet } from "../lib/staffPointsApi";

interface Props { actorId: string; actorName?: string; user: { id: string; name: string; email: string }; onClose: () => void }
const movementNames: Record<string, string> = {
  POINT_PURCHASE: "Compra de puntos", BOOST_PURCHASE: "Compra de boost", EMOJI_PURCHASE: "Compra de emoji",
  PREMIUM_REWARD: "Recompensa Premium", COMPENSATION: "Ajuste admin.",
};

export function StaffPointsDialog({ actorId, actorName, user, onClose }: Props) {
  const storageKey = attemptStorageKey(actorId, user.id);
  const [restored] = useState(() => {
    try { return { attempt: readAttempt(storageKey), error: "" }; }
    catch { return { attempt: null, error: "No pudimos leer la operación guardada. No se enviarán ajustes; recuperá el almacenamiento de esta pestaña antes de continuar." }; }
  });
  const [attempt, setAttempt] = useState<AdjustmentAttempt | null>(restored.attempt);
  const [amount, setAmount] = useState(restored.attempt?.delta.replace(/^-/, "") ?? "");
  const [direction, setDirection] = useState<"add" | "remove">(restored.attempt?.delta.startsWith("-") ? "remove" : "add");
  const [tab, setTab] = useState<"adjustment" | "history">("adjustment");
  const delta = direction === "remove" ? `-${amount}` : amount;
  const [reason, setReason] = useState(restored.attempt?.reason ?? "");
  const [review, setReview] = useState(false);
  const [wallet, setWallet] = useState<StaffWallet | null>(null);
  const [movements, setMovements] = useState<StaffMovements | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const loading = isLoading || isRefreshing;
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
  const confirmation = useRef<HTMLDivElement>(null);
  const amountInput = useRef<HTMLInputElement>(null);
  const wasReview = useRef(false);
  const cooldown = Math.max(0, Math.ceil(((attempt?.retryAt ?? 0) - now) / 1000));
  const queryCooldown = Math.max(0, Math.ceil((queryRetryAt - now) / 1000));
  const self = actorId.toLowerCase() === user.id.toLowerCase();
  const draftError = !/^[1-9]\d*$/.test(amount) ? validateAdjustment("0", reason) : validateAdjustment(delta, reason);
  const projectedBalance = wallet && /^[1-9]\d*$/.test(amount) && BigInt(amount) <= 50000n
    ? BigInt(wallet.balance) + BigInt(delta) : null;

  async function refresh() {
    if (fetching.current || posting.current || queryRetryAt > Date.now()) return;
    fetching.current = true;
    const seq = ++generation.current;
    controller.current?.abort();
    const request = new AbortController();
    controller.current = request;
    setIsLoading(!wallet);
    setIsRefreshing(!!wallet);
    setLoadError("");
    try {
      const [nextWallet, firstPage] = await Promise.all([
        getStaffWallet(user.id, request.signal), getStaffMovements(user.id, undefined, request.signal),
      ]);
      // Refresh the loaded depth instead of collapsing a paginated history to its first page.
      let nextMovements = firstPage;
      while (nextMovements.nextCursor && nextMovements.data.length < (movements?.data.length ?? 0)) {
        const page = await getStaffMovements(user.id, nextMovements.nextCursor, request.signal);
        nextMovements = { data: [...nextMovements.data, ...page.data], nextCursor: page.nextCursor };
      }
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
        if (alive.current) { setIsLoading(false); setIsRefreshing(false); }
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

  useEffect(() => {
    if (review) confirmation.current?.focus({ preventScroll: true });
    else if (wasReview.current) amountInput.current?.focus({ preventScroll: true });
    wasReview.current = review;
  }, [review]);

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
    const invalid = draftError;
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
        setAttempt(null); setReview(false); setAmount(""); setDirection("add"); setReason("");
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
  const balanceSummary = <div className="staff-points-preview" role="group" aria-label="Resumen del ajuste">
    <dl>
      <div><dt>Saldo actual (puntos)</dt><dd>{wallet ? formatPoints(wallet.balance) : "—"}</dd></div>
      <div><dt>Ajuste (puntos)</dt><dd className={projectedBalance !== null ? direction === "add" ? "staff-points-positive" : "staff-points-negative" : undefined}>{projectedBalance !== null ? `${direction === "add" ? "+" : "−"}${formatPoints(amount)}` : "—"}</dd></div>
      <div className="staff-points-result"><dt>Saldo resultante estimado</dt><dd className={projectedBalance !== null && projectedBalance < 0n ? "staff-points-negative" : undefined}><strong>{projectedBalance !== null ? `${projectedBalance.toLocaleString("es-AR")} puntos` : "—"}</strong></dd></div>
    </dl>
    {projectedBalance !== null && projectedBalance < 0n && <p className="staff-points-negative">No puedes quitar más puntos de los disponibles.</p>}
  </div>;
  return (
    <div className="staff-modal-overlay" role="presentation">
      <div ref={dialog} tabIndex={-1} className="staff-modal staff-points-modal" role="dialog" aria-modal="true" aria-labelledby="staff-points-title"
        onKeyDown={event => {
          if (event.key === "Escape") { event.stopPropagation(); if (!posting.current) onClose(); }
          if (event.key === "Tab") {
            const controls = Array.from(dialog.current?.querySelectorAll<HTMLElement>('button:not(:disabled):not([tabindex="-1"]), input:not(:disabled), textarea:not(:disabled), .staff-points-actor[tabindex="0"]') ?? []).filter(control => !control.closest('[hidden]'));
            if (!controls?.length) { event.preventDefault(); return; }
            const first = controls[0], last = controls[controls.length - 1];
            if (event.shiftKey && (document.activeElement === first || document.activeElement === dialog.current)) { event.preventDefault(); last.focus(); }
            else if (!event.shiftKey && (document.activeElement === last || document.activeElement === dialog.current)) { event.preventDefault(); first.focus(); }
          }
        }}>
        <h2 id="staff-points-title">Ajustar puntos</h2>
        <p className="staff-modal-subtitle"><strong>{user.name}</strong> · {user.email}</p>
        <section aria-label="Saldo e historial">
          <div className="staff-points-balance">
            <div aria-live="polite"><span className="staff-muted">Saldo actual</span><strong>{wallet ? `${formatPoints(wallet.balance)} puntos` : "Sin consultar"}</strong></div>
            <button className="secondary-button staff-points-refresh" type="button" aria-label="Actualizar saldo e historial" aria-busy={isRefreshing} title="Actualizar saldo e historial" disabled={loading || busy || queryCooldown > 0} onClick={() => void refresh()}>
              <svg className={isRefreshing ? "staff-points-refresh-spinning" : undefined} width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M20 7v5h-5M4 17v-5h5" /><path d="M6 7a7 7 0 0 1 12-1l2 6M4 12l2 6a7 7 0 0 0 12-1" /></svg>
              {queryCooldown > 0 ? `${queryCooldown} s` : "Actualizar"}
            </button>
          </div>
          {isLoading && <p role="status">Consultando Billing…</p>}
          {wallet ? <p className="staff-points-refresh-notice" role={loadError ? "alert" : undefined} title={loadError || undefined}>{loadError || "\u00a0"}</p>
            : loadError && <p className="form-error" role="alert">{loadError}</p>}
        </section>
        <div role="tablist" aria-label="Administración de puntos" className="staff-points-tabs">
          {(["adjustment", "history"] as const).map(value => <button key={value} id={`points-tab-${value}`} type="button" role="tab" aria-selected={tab === value} aria-controls={`points-panel-${value}`} tabIndex={tab === value ? 0 : -1} onClick={() => setTab(value)} onKeyDown={event => {
            if (["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) {
              event.preventDefault();
              const next = event.key === "Home" ? "adjustment" : event.key === "End" ? "history" : value === "adjustment" ? "history" : "adjustment";
              setTab(next); document.getElementById(`points-tab-${next}`)?.focus();
            }
          }}>{value === "adjustment" ? "Ajustar puntos" : "Historial de movimientos"}</button>)}
        </div>
        <div className="staff-points-panels">
        <section id="points-panel-history" role="tabpanel" aria-labelledby="points-tab-history" hidden={tab !== "history"}>
          <p className="staff-muted">Movimientos en orden cronológico.</p>
          {movements && <>
            {!movements.data.length ? <p className="staff-muted">Sin movimientos.</p> : <div className="staff-users-table-scroll">
              <table className="staff-users-table staff-points-history"><thead><tr><th scope="col">Fecha</th><th scope="col">Movimiento</th><th scope="col" className="staff-points-number">Puntos</th><th scope="col" className="staff-points-number">Saldo posterior</th><th scope="col">Motivo / responsable</th></tr></thead>
                <tbody>{movements.data.map(row => {
                  const responsible = row.actorId?.toLowerCase() === actorId.toLowerCase() ? actorName
                    : row.actorId?.toLowerCase() === user.id.toLowerCase() ? user.name : undefined;
                  return <tr key={row.id}>
                  <td><time dateTime={row.createdAt} title={new Date(row.createdAt).toLocaleString("es-AR")}>{new Date(row.createdAt).toLocaleDateString("es-AR", { day: "2-digit", month: "2-digit", year: "2-digit" })}<small>{new Date(row.createdAt).toLocaleTimeString("es-AR", { hour: "2-digit", minute: "2-digit" })}</small></time></td><td>{movementNames[row.type] ?? "Movimiento de puntos"}</td>
                  <td className={`staff-points-number ${BigInt(row.delta) > 0 ? "staff-points-positive" : "staff-points-negative"}`}>{BigInt(row.delta) > 0 ? "+" : ""}{formatPoints(row.delta)}</td><td className="staff-points-number">{formatPoints(row.balanceAfter)}</td>
                  <td>{row.reason ?? "—"}{row.actorId && <small className="staff-points-actor" title={`Responsable: ${row.actorId}`} tabIndex={0}>{responsible ? `por ${responsible}` : "Responsable no disponible"}</small>}</td>
                </tr>; })}</tbody></table>
            </div>}
            {movements.nextCursor && <button className="secondary-button" disabled={loading || loadingMore || busy || queryCooldown > 0} onClick={() => void loadMore()} type="button">{loadingMore ? "Cargando…" : "Cargar más movimientos"}</button>}
          </>}
        </section>
        <section id="points-panel-adjustment" role="tabpanel" aria-labelledby="points-tab-adjustment" hidden={tab !== "adjustment"} className="staff-points-adjustment">
          {self && <p role="alert">No podés ajustar tu propio saldo.</p>}
          {restored.error && <p className="form-error" role="alert">{restored.error}</p>}
          {notice && <p className="form-success" role="status">{notice}</p>}
          <div className="staff-points-stage">
          {review ? <div ref={confirmation} tabIndex={-1} className="staff-points-confirmation" role="group" aria-label="Confirmar ajuste">
            <h3>Confirmar ajuste</h3>
            <p>Usuario: <strong>{user.name}</strong> ({user.email})</p>
            {balanceSummary}
            <div className="staff-points-confirmation-reason"><span className="staff-muted">Motivo</span><p>{reason.trim()}</p></div>
          </div> : <form id="staff-points-form" onSubmit={event => {
            event.preventDefault();
            if (locked || review || loading || !wallet) return;
            const invalid = draftError;
            if (invalid) { setError(invalid); return; }
            setError(""); setNotice(""); setReview(true);
          }}>
            <div role="group" aria-label="Tipo de ajuste" className="staff-points-direction">
              <button type="button" aria-pressed={direction === "add"} disabled={locked || review} onClick={() => setDirection("add")}><span aria-hidden="true">+</span> Agregar puntos</button>
              <button type="button" aria-pressed={direction === "remove"} disabled={locked || review} onClick={() => setDirection("remove")}><span aria-hidden="true">−</span> Quitar puntos</button>
            </div>
            <label className="staff-modal-field">Cantidad de puntos
              <input ref={amountInput} value={amount} disabled={locked || review} inputMode="numeric" onChange={event => setAmount(event.target.value)} placeholder="100" aria-describedby="points-amount-hint" />
            </label>
            <p id="points-amount-hint" className="staff-muted">Ingresá una cantidad positiva. Máximo 50.000 por operación.</p>
            {balanceSummary}
            <label className="staff-modal-field">Motivo
              <textarea value={reason} disabled={locked || review} maxLength={500} rows={3} onChange={event => setReason(event.target.value)} />
            </label>
          </form>}
          </div>
          {error && <p className="form-error" role="alert">{error}</p>}
          {attempt && !review && <>
            <p className="staff-muted">Operación conservada: {attempt.delta} puntos. Motivo: {attempt.reason}. Reintentar utiliza la misma clave, sin duplicar un ajuste confirmado.</p>
            <button type="button" className="primary-button" disabled={busy || loading || cooldown > 0 || self || !!restored.error} onClick={() => void submit()}>
              {busy ? "Procesando…" : cooldown > 0 ? `Reintentar en ${cooldown} s` : "Reintentar misma operación"}
            </button>
          </>}
        </section>
        </div>
        <div className="staff-modal-actions">
          {tab === "adjustment" && review ? <>
            <button type="button" className="secondary-button staff-points-footer-button" disabled={busy} onClick={() => setReview(false)}><span className="staff-points-button-label">Volver a editar</span><span className="staff-points-button-size" aria-hidden="true">Volver a editar</span></button>
            <button type="button" className={`${direction === "add" ? "primary-button" : "danger-button"} staff-points-footer-button`} disabled={busy || loading || self || !!restored.error} onClick={() => void submit()}><span className="staff-points-button-label">{busy ? "Procesando…" : "Confirmar ajuste"}</span><span className="staff-points-button-size" aria-hidden="true">Confirmar ajuste</span></button>
          </> : <button className={`secondary-button${tab === "adjustment" ? " staff-points-footer-button" : ""}`} type="button" disabled={busy} onClick={() => { if (!posting.current) onClose(); }}><span className="staff-points-button-label">{tab === "history" ? "Cerrar" : "Cancelar"}</span>{tab === "adjustment" && <span className="staff-points-button-size" aria-hidden="true">Volver a editar</span>}</button>}
          {tab === "adjustment" && !review && !attempt && <button type="submit" form="staff-points-form" className="primary-button staff-points-footer-button" disabled={locked || loading || !wallet}><span className="staff-points-button-label">Revisar ajuste</span><span className="staff-points-button-size" aria-hidden="true">Confirmar ajuste</span></button>}
        </div>
      </div>
    </div>
  );
}
