import { useState, type FormEvent } from "react";
import { useNavigate, Link } from "react-router-dom";
import { toast } from "sonner";
import { supabase, friendlyError } from "@/lib/supabase";
import { useAuth, homeFor } from "@/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field, FullPageSpinner } from "@/components/common";
import { AuthCard } from "./AuthCard";

export default function ResetPassword() {
  const { session, profile, loading } = useAuth();
  const navigate = useNavigate();
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (loading) return <FullPageSpinner />;
  if (!session)
    return (
      <AuthCard title="Link expired">
        <p>This reset link is invalid or has expired.</p>
        <Button asChild className="mt-4 w-full"><Link to="/forgot-password">Request a new link</Link></Button>
      </AuthCard>
    );

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (password.length < 8) { setError("Use at least 8 characters"); return; }
    if (password !== confirm) { setError("Passwords do not match"); return; }
    setBusy(true);
    const { error } = await supabase.auth.updateUser({ password });
    setBusy(false);
    if (error) { setError(friendlyError(error.message)); return; }
    toast.success("Password updated");
    navigate(homeFor(profile?.role), { replace: true });
    window.location.reload(); // clear recovery state
  }

  return (
    <AuthCard title="Choose a new password">
      <form onSubmit={submit} noValidate className="space-y-4">
        <Field label="New password" htmlFor="pw" hint="At least 8 characters.">
          <Input id="pw" type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} />
        </Field>
        <Field label="Confirm new password" htmlFor="pw2" error={error}>
          <Input id="pw2" type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} invalid={!!error} />
        </Field>
        <Button type="submit" size="lg" className="w-full" loading={busy}>Save password</Button>
      </form>
    </AuthCard>
  );
}
