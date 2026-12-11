import { Link, useSearchParams } from "react-router-dom";
import { MailCheck } from "lucide-react";
import { toast } from "sonner";
import { supabase, friendlyError } from "@/lib/supabase";
import { Button } from "@/components/ui/button";
import { AuthCard } from "./AuthCard";

export default function CheckEmail() {
  const [params] = useSearchParams();
  const email = params.get("email") ?? "";
  async function resend() {
    const { error } = await supabase.auth.resend({ type: "signup", email, options: { emailRedirectTo: `${window.location.origin}/login?verified=1` } });
    if (error) toast.error(friendlyError(error.message)); else toast.success("Verification email sent again");
  }
  return (
    <AuthCard title="Check your email">
      <div className="flex flex-col items-center text-center">
        <MailCheck className="h-12 w-12 text-teal" aria-hidden />
        <p className="mt-3">We sent a verification link to <strong className="break-all">{email || "your email"}</strong>.</p>
        <p className="mt-1 text-sm text-muted-foreground">Open it on this phone to activate your account. Check spam if you can't find it.</p>
        {email && <Button variant="outline" className="mt-5 w-full" onClick={resend}>Resend email</Button>}
        <Button asChild variant="ghost" className="mt-2 w-full"><Link to="/login">Back to log in</Link></Button>
      </div>
    </AuthCard>
  );
}
