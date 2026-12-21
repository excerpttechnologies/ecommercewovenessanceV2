"use client";
import { AlertTriangle, HelpCircle } from "lucide-react";
import { useEffect, useRef } from "react";
import { useConfirm } from "@/store/confirm";
import { Button } from "@/components/ui/button";

/** Renders the popup asked for with `askConfirm()`. Mounted once in the admin shell. */
export function ConfirmDialog() {
  const request = useConfirm((state) => state.request);
  const answer = useConfirm((state) => state.answer);
  const okRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!request) return;
    okRef.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      // Stop here so an order popup underneath doesn't close too.
      event.stopPropagation();
      answer(false);
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [request, answer]);

  if (!request) return null;
  const Icon = request.danger ? AlertTriangle : HelpCircle;

  return (
    <div
      className="fixed inset-0 z-[80] flex items-center justify-center bg-ink/50 p-4"
      onMouseDown={(event) => { if (event.target === event.currentTarget) answer(false); }}
    >
      <section
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="confirm-title"
        aria-describedby={request.message ? "confirm-message" : undefined}
        className="we-toast-in w-full max-w-md overflow-hidden rounded-xl border border-line bg-ivory shadow-xl"
      >
        <div className="flex gap-4 px-6 pb-5 pt-6">
          <span className={request.danger ? "flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-red-50 text-red-700" : "flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-maroon/10 text-maroon"}>
            <Icon className="h-5 w-5" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <h2 id="confirm-title" className="font-heading text-xl text-ink">{request.title}</h2>
            {request.message && <p id="confirm-message" className="mt-1.5 text-sm leading-relaxed text-ink/75">{request.message}</p>}
          </div>
        </div>
        <footer className="flex justify-end gap-2 border-t border-line bg-white px-6 py-4">
          <Button type="button" variant="outline" onClick={() => answer(false)}>{request.cancelLabel ?? "Cancel"}</Button>
          <Button ref={okRef} type="button" variant={request.danger ? "danger" : "primary"} onClick={() => answer(true)}>{request.confirmLabel ?? "Yes, continue"}</Button>
        </footer>
      </section>
    </div>
  );
}
