import { useState, type FormEvent } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { Eye, EyeOff, Home, Wrench } from "lucide-react";
import { toast } from "sonner";
import { supabase, friendlyError } from "@/lib/supabase";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/common";
import { normalizeGhanaPhone, PHONE_HINT, cn } from "@/lib/utils";
import { AuthCard } from "./AuthCard";

type Errors = Partial<Record<"role" | "name" | "email" | "phone" | "password", string>>;

export default function Signup() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const [role, setRole] = useState<"customer" | "provider" | null>(
    params.get("role") === "provider" ? "provider" : params.get("role") === "customer" ? "customer" : null,
  );
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [errors, setErrors] = useState<Errors>({});
  const [busy, setBusy] = useState(false);

  function validate(): Errors {
    const e: Errors = {};
    if (!role) e.role = "Choose how you will use Boafo";
    if (name.trim().length < 2) e.name = "Enter your full name";
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) e.email = "Enter a valid email address";
    if (!normalizeGhanaPhone(phone)) e.phone = PHONE_HINT;
    if (password.length < 8) e.password = "Use at least 8 characters";
    return e;
  }

  async function submit(ev: FormEvent) {
    ev.preventDefault();
    const e = validate();
    setErrors(e);
    if (Object.keys(e).length) return;
    setBusy(true);
    try {
      const normalized = normalizeGhanaPhone(phone)!;
      const { data: available, error: phoneErr } = await supabase.rpc("phone_available", { p_phone: normalized });
      if (phoneErr) throw phoneErr;
      if (!available) {
        setErrors({ phone: "This phone number is already registered. Each account needs its own number." });
        return;
      }
      const { error } = await supabase.auth.signUp({
        email: email.trim().toLowerCase(),
        password,
        options: {
          data: { role, full_name: name.trim(), phone: normalized },
          emailRedirectTo: `${window.location.origin}/login?verified=1`,
        },
      });
      if (error) throw error;
      navigate(`/check-email?email=${encodeURIComponent(email.trim().toLowerCase())}`);
    } catch (err) {
      const msg = friendlyError((err as Error).message);
      if (/already registered|already been registered/i.test(msg)) setErrors({ email: "An account with this email already exists. Log in instead." });
      else toast.error(msg);
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthCard title="Create your account" subtitle="One account per role. To both offer and request services, use two accounts."
      footer={<>Already have an account? <Link to="/login" className="font-semibold text-teal underline">Log in</Link></>}>
      <form onSubmit={submit} noValidate className="space-y-4">
        <fieldset>
          <legend className="mb-2 text-sm font-medium">How will you use Boafo?</legend>
          <div className="grid grid-cols-2 gap-2">
            {([
              { v: "customer", label: "I need a service", icon: Home },
              { v: "provider", label: "I offer a service", icon: Wrench },
            ] as const).map(({ v, label, icon: Icon }) => (
              <label key={v} className={cn("flex min-h-[88px] cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border-2 p-3 text-center text-sm font-semibold",
                role === v ? "border-teal bg-teal-50 text-teal-700" : "border-border bg-white")}>
                <input type="radio" name="role" value={v} checked={role === v} onChange={() => setRole(v)} className="sr-only" />
                <Icon className="h-6 w-6" aria-hidden />{label}
              </label>
            ))}
          </div>
          {errors.role && <p className="mt-1 text-sm text-danger" role="alert">{errors.role}</p>}
        </fieldset>
        <Field label="Full name" htmlFor="name" error={errors.name}>
          <Input id="name" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} invalid={!!errors.name} />
        </Field>
        <Field label="Email" htmlFor="email" error={errors.email}>
          <Input id="email" type="email" autoComplete="email" inputMode="email" value={email} onChange={(e) => setEmail(e.target.value)} invalid={!!errors.email} />
        </Field>
        <Field label="Phone number" htmlFor="phone" error={errors.phone} hint="Never shown to other users.">
          <Input id="phone" type="tel" autoComplete="tel" inputMode="tel" placeholder="024 123 4567" value={phone}
            onChange={(e) => setPhone(e.target.value)} onBlur={() => phone && !normalizeGhanaPhone(phone) && setErrors((x) => ({ ...x, phone: PHONE_HINT }))}
            invalid={!!errors.phone} />
        </Field>
        <Field label="Password" htmlFor="password" error={errors.password} hint="At least 8 characters.">
          <div className="relative">
            <Input id="password" type={show ? "text" : "password"} autoComplete="new-password" value={password}
              onChange={(e) => setPassword(e.target.value)} invalid={!!errors.password} className="pr-12" />
            <button type="button" onClick={() => setShow(!show)} className="absolute right-0 top-0 flex h-11 w-11 items-center justify-center text-slate-500"
              aria-label={show ? "Hide password" : "Show password"}>{show ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}</button>
          </div>
        </Field>
        <Button type="submit" className="w-full" size="lg" loading={busy}>Create account</Button>
      </form>
    </AuthCard>
  );
}
