import { redirect } from "next/navigation";
import { resolveAppSession } from "@/lib/session";
import { LoginForm } from "./login-form";

export const dynamic = "force-dynamic";

export default async function LoginPage() {
  const session = await resolveAppSession();
  if (session) {
    redirect("/");
  }

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-md flex-col justify-center px-6 py-12">
      <div className="rounded-2xl border border-[var(--border)] bg-white/90 p-8 shadow-sm backdrop-blur">
        <p className="text-sm font-semibold tracking-[0.2em] text-accent uppercase">AutoMon</p>
        <h1 className="mt-3 text-3xl font-semibold tracking-tight text-ink-950">Sign in</h1>
        <p className="mt-2 text-sm text-ink-500">
          Monitor automations that run anywhere. Use a seeded local account to continue.
        </p>
        <div className="mt-8">
          <LoginForm />
        </div>
      </div>
    </main>
  );
}
