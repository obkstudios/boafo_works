import { useEffect, useState } from "react";
import { ImageOff } from "lucide-react";
import { signedUrl, type Bucket } from "@/lib/image";
import { cn } from "@/lib/utils";

/** Loads a private file through a short-lived signed URL. Lazy: only fetched when rendered. */
export function SignedImage({ bucket, path, alt, className, onClickOpen = true }: {
  bucket: Bucket; path: string; alt: string; className?: string; onClickOpen?: boolean;
}) {
  const [url, setUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let alive = true;
    signedUrl(bucket, path).then((u) => { if (alive) { setUrl(u); setFailed(!u); } });
    return () => { alive = false; };
  }, [bucket, path]);

  if (failed)
    return (
      <div className={cn("flex items-center justify-center gap-1 rounded-lg bg-surface text-xs text-muted-foreground", className)}>
        <ImageOff className="h-4 w-4" aria-hidden /> Not available
      </div>
    );
  if (!url) return <div className={cn("animate-pulse rounded-lg bg-navy-50", className)} />;
  const img = <img src={url} alt={alt} loading="lazy" className={cn("rounded-lg object-cover", className)} />;
  return onClickOpen ? <a href={url} target="_blank" rel="noreferrer">{img}</a> : img;
}
