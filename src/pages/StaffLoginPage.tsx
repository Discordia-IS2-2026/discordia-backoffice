import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../lib/authContext";
import { Spinner } from "../components/Spinner";

export function StaffLoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setIsSubmitting(true);
    const form = new FormData(e.currentTarget);
    try {
      await login(form.get("email") as string, form.get("password") as string);
      navigate("/staff");
    } catch {
      setError("Correo electrónico o contraseña incorrectos");
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <div className="staff-login-page">
      <div className="staff-login-card">
        <h1>Discordia — Panel de moderación</h1>
        <p className="field-help">Acceso exclusivo para cuentas con rol de moderador.</p>

        <form aria-describedby={error ? "login-error" : undefined} className="stack" onSubmit={handleSubmit}>
          <label htmlFor="email">
            Correo electrónico
            <input autoComplete="email" id="email" name="email" required type="email" />
          </label>
          <label htmlFor="password">
            Contraseña
            <input autoComplete="current-password" id="password" minLength={8} name="password" required type="password" />
          </label>

          {error && (
            <span className="form-error" id="login-error" role="alert">
              {error}
            </span>
          )}

          <button className="primary-button" disabled={isSubmitting} type="submit">
            {isSubmitting && <Spinner />}
            {isSubmitting ? "Ingresando…" : "Ingresar"}
          </button>
        </form>
      </div>
    </div>
  );
}
