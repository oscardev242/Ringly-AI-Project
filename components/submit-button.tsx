"use client";

import { useFormStatus } from "react-dom";

export function SubmitButton({ children }: { children: React.ReactNode }) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      className="inline-flex min-h-[50px] w-full items-center justify-center rounded-2xl bg-violet px-6 font-semibold text-white hover:bg-violet-dark disabled:opacity-60"
    >
      {pending ? "Please wait…" : children}
    </button>
  );
}
