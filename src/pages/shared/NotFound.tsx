import { Link } from "react-router-dom";
import { Compass } from "lucide-react";
import { useAuth, homeFor } from "@/hooks/useAuth";
import { Button } from "@/components/ui/button";

export default function NotFound() {
  const { profile } = useAuth();
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-3 p-6 text-center">
      <Compass className="h-12 w-12 text-navy" aria-hidden />
      <h1 className="text-xl font-bold">Page not found</h1>
      <p className="text-muted-foreground">The page you're looking for doesn't exist.</p>
      <Button asChild><Link to={profile ? homeFor(profile.role) : "/"}>Go home</Link></Button>
    </div>
  );
}
