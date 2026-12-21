"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { retryMyCheckout } from "@/lib/actions/billing";

export default function CheckoutCanceledPage() {
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function retry() {
    setError(null);
    startTransition(async () => {
      const result = await retryMyCheckout();
      if ("error" in result) {
        setError(result.error);
        return;
      }
      window.location.href = result.url;
    });
  }

  return (
    <main className="mx-auto flex min-h-screen max-w-sm flex-col justify-center gap-4 px-6 text-center">
      <h1 className="text-2xl font-bold">Checkout canceled</h1>
      <p className="text-muted">
        Your card wasn&apos;t charged and your business hasn&apos;t been created yet. You can
        pick up where you left off, or start again from pricing.
      </p>
      {error && (
        <p role="alert" className="text-sm text-red-600">
          {error}
        </p>
      )}
      <button
        type="button"
        className="btn"
        onClick={retry}
        disabled={isPending}
        style={{ margin: "0 auto" }}
      >
        {isPending ? "Starting checkout…" : "Try payment again"}
      </button>
      <p className="text-muted text-sm">
        <Link href="/#pricing">Back to pricing</Link>
      </p>
    </main>
  );
}
