import { LoginForm } from "@/components/login-form";

export const metadata = { title: "Acceso" };

export default function LoginPage() {
  return (
    <div className="content"><div className="card quick-card">
      <span className="eyebrow">Acceso por invitación</span><h1>Entra a tu finca</h1><p className="subtitle">No existe registro público. El propietario invita a cada miembro y asigna su rol.</p>
      <LoginForm />
    </div></div>
  );
}
