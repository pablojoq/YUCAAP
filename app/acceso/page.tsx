import { LoginForm } from "@/components/login-form";
import { Icon } from "@/components/field/icon";

export const metadata = { title: "Acceso" };

export default function LoginPage() {
  return (
    <div className="auth-page"><div className="auth-card">
      <div className="brand"><span className="brand-symbol"><Icon name="leaf"/></span><span>Yuca<span className="brand-light">App</span></span></div>
      <h1>Tu finca, al día.</h1><p className="subtitle">Ingresa para continuar con tus labores.</p>
      <LoginForm />
    </div></div>
  );
}
