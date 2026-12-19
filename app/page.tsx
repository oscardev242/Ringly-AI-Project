import Link from "next/link";

export default function Home() {
  return (
    <main className="mx-auto flex min-h-screen max-w-xl flex-col items-start justify-center gap-6 px-6">
      <span className="font-bold text-ink">Ringly</span>
      <h1 className="text-4xl font-bold leading-tight">
        Your phone gets answered, even when you can&apos;t
      </h1>
      <p className="text-muted">
        Ringly is an AI receptionist for trades businesses. It picks up day
        and night, books straight into your schedule and tells you what
        happened.
      </p>
      <p className="text-sm text-muted">
        Marketing site to come — this is the Phase 1 scaffold. Jump to:
      </p>
      <div className="flex gap-3">
        <Link
          href="/signup"
          className="inline-flex min-h-[50px] items-center rounded-2xl bg-violet px-6 font-semibold text-white hover:bg-violet-dark"
        >
          Create an account
        </Link>
        <Link
          href="/login"
          className="inline-flex min-h-[50px] items-center rounded-2xl border border-line px-6 font-semibold hover:bg-lav"
        >
          Sign in
        </Link>
      </div>
    </main>
  );
}
