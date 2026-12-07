import Link from "next/link";
import { AuthForm } from "@/components/auth-form";
import { signupEnabled } from "@/lib/auth-rules";
export default function Page() {
  if (signupEnabled()) return <AuthForm mode="signup" />;
  return (
    <div className="auth-page">
      <div className="auth-card">
        <Link className="brand" href="/acceso">
          YucaApp
        </Link>
        <h1>Registro por invitación</h1>
        <p className="notice" role="status">
          Las cuentas nuevas se crean sólo por invitación. Pide al administrador
          de tu finca que te invite desde Finca → Miembros.
        </p>
        <Link href="/acceso">Volver a ingresar</Link>
      </div>
    </div>
  );
}
