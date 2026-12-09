"use client";

import { Button } from "@/components/ui/button";

export default function ErrorPage({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className="flex min-h-[50svh] flex-col items-center justify-center gap-3 text-center">
      <h1 className="text-2xl font-semibold tracking-tight">Algo salió mal</h1>
      <p className="text-muted-foreground">Ocurrió un error inesperado. Inténtelo de nuevo; si persiste, avise al equipo de sistemas.</p>
      <Button onClick={reset}>Reintentar</Button>
    </div>
  );
}
