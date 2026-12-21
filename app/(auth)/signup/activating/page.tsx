"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { checkMyProvisioning } from "@/lib/actions/billing";

const MAX_ATTEMPTS = 20;
const POLL_MS = 1500;

export default function ActivatingPage() {
  const router = useRouter();
  const [attempts, setAttempts] = useState(0);
  const [timedOut, setTimedOut] = useState(false);

  useEffect(() => {
    let cancelled = false;

    async function poll() {
      const ready = await checkMyProvisioning();
      if (cancelled) return;
      if (ready) {
        router.replace("/overview");
        return;
      }
      setAttempts((a) => {
        const next = a + 1;
        if (next >= MAX_ATTEMPTS) setTimedOut(true);
        return next;
      });
    }

    if (attempts === 0) poll();
    if (attempts >= MAX_ATTEMPTS) return;
    const id = setTimeout(poll, POLL_MS);
    return () => {
      cancelled = true;
      clearTimeout(id);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [attempts]);

  return (
    <main className="mx-auto flex min-h-screen max-w-sm flex-col justify-center gap-4 px-6 text-center">
      <h1 className="text-2xl font-bold">
        {timedOut ? "Still setting things up" : "Setting up your account"}
      </h1>
      <p className="text-muted">
        {timedOut
          ? "Payment went through, but your business is taking a little longer than usual to finish setting up. Refresh this page in a minute, or get in touch if it still hasn't appeared."
          : "Stripe confirmed your payment. Finishing setting up your business — this only takes a few seconds."}
      </p>
    </main>
  );
}
