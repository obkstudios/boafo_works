import { useEffect, useState, type FormEvent } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import { supabase, friendlyError } from "@/lib/supabase";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/common";
import { AuthCard } from "./AuthCard";

export default function Login() {
  const [params] = useSearchParams();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [unconfirmed, setUnconfirmed] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (params.get("verified")) toast.success("Email verified. You can log in now.");
  }, [params]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setUnconfirmed(false);
    if (!email || !password) { setError("Enter your email and password"); return; }
    setBusy(true);
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim().toLowerCase(), password });
    setBusy(false);
    if (error) {
      if (/not confirmed/i.test(error.message)) {
        setUnconfirmed(true);
        setError("Please verify your email first. Check your inbox for the link.");
      } else if (/invalid login/i.test(error.message)) {
        setError("Email or password is incorrect");
      } else setError(friendlyError(error.message));
    }
    // on success, GuestOnly redirects to the right home for the role
  }

  async function resend() {
    const { error } = await supabase.auth.resend({ type: "signup", email: email.trim().toLowerCase(),
      options: { emailRedirectTo: `${window.location.origin}/login?verified=1` } });
    if (error) toast.error(friendlyError(error.message));
    else toast.success("Verification email sent");
  }

  return (
    <AuthCard title="Log in" footer={<>New to Boafo? <Link to="/signup" className="font-semibold text-teal underline">Create an account</Link></>}>
      <form onSubmit={submit} noValidate className="space-y-4">
        <Field label="Email" htmlFor="email">
          <Input id="email" type="email" autoComplete="email" inputMode="email" value={email} onChange={(e) => setEmail(e.target.value)} />
        </Field>
        <Field label="Password" htmlFor="password">
          <Input id="password" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
        </Field>
        {error && <p className="text-sm text-danger" role="alert">{error}</p>}
        {unconfirmed && <Button type="button" variant="outline" className="w-full" onClick={resend}>Resend verification email</Button>}
        <Button type="submit" size="lg" className="w-full" loading={busy}>Log in</Button>
        <p className="text-center"><Link to="/forgot-password" className="inline-flex min-h-tap items-center text-sm font-medium text-teal underline">Forgot password?</Link></p>
      </form>
    </AuthCard>
  );
}
