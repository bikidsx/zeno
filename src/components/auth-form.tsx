"use client";

import { Button } from "@/components/ui/button";
import { signIn, signUp } from "@/lib/auth-client";
import { cn } from "@/lib/utils";
import { AlertTriangle, Loader2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

export function AuthForm({
  mode,
  githubEnabled,
}: {
  mode: "sign-in" | "sign-up";
  githubEnabled: boolean;
}) {
  const router = useRouter();
  const isSignUp = mode === "sign-up";

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = isSignUp
        ? await signUp.email({ email, password, name: name || email })
        : await signIn.email({ email, password });
      if (res.error) {
        setError(res.error.message ?? "Something went wrong.");
        return;
      }
      router.push("/");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      setBusy(false);
    }
  }

  async function github() {
    setError(null);
    await signIn.social({ provider: "github", callbackURL: "/" });
  }

  return (
    <div className="w-full max-w-sm">
      <div className="mb-8 text-center">
        <div className="font-display text-ink mb-6 text-[24px] font-bold tracking-[-0.03em]">
          Zeno
        </div>
        <h1 className="display-md text-ink">
          {isSignUp ? "Create your account" : "Welcome back"}
        </h1>
        <p className="text-body mt-2 text-[15px]">
          {isSignUp
            ? "Start authoring end-to-end tests with AI."
            : "Sign in to continue to Zeno."}
        </p>
      </div>

      {githubEnabled && (
        <>
          <Button
            variant="outline"
            className="border-hairline-strong text-ink h-11 w-full rounded-full"
            onClick={github}
            type="button"
          >
            <GitHubIcon />
            Continue with GitHub
          </Button>
          <div className="my-5 flex items-center gap-3">
            <span className="bg-hairline h-px flex-1" />
            <span className="text-mute text-[12px]">or</span>
            <span className="bg-hairline h-px flex-1" />
          </div>
        </>
      )}

      <form onSubmit={onSubmit} className="flex flex-col gap-3">
        {isSignUp && (
          <Field
            label="Name"
            value={name}
            onChange={setName}
            placeholder="Ada Lovelace"
            autoComplete="name"
          />
        )}
        <Field
          label="Email"
          type="email"
          value={email}
          onChange={setEmail}
          placeholder="you@example.com"
          autoComplete="email"
          required
        />
        <Field
          label="Password"
          type="password"
          value={password}
          onChange={setPassword}
          placeholder={isSignUp ? "At least 8 characters" : "••••••••"}
          autoComplete={isSignUp ? "new-password" : "current-password"}
          required
        />

        {error && (
          <div className="border-hairline bg-surface-card flex items-start gap-2 rounded-[10px] border px-3 py-2">
            <AlertTriangle className="text-primary mt-0.5 size-4 shrink-0" />
            <p className="text-body text-[13px]">{error}</p>
          </div>
        )}

        <Button
          type="submit"
          disabled={busy}
          className="mt-1 h-11 w-full"
        >
          {busy && <Loader2 className="size-4 animate-spin" />}
          {isSignUp ? "Create account" : "Sign in"}
        </Button>
      </form>

      <p className="text-body mt-6 text-center text-[13px]">
        {isSignUp ? "Already have an account? " : "No account yet? "}
        <Link
          href={isSignUp ? "/sign-in" : "/sign-up"}
          className="text-link hover:text-link-deep font-medium"
        >
          {isSignUp ? "Sign in" : "Sign up"}
        </Link>
      </p>
    </div>
  );
}

function Field({
  label,
  value,
  onChange,
  type = "text",
  placeholder,
  autoComplete,
  required,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  type?: string;
  placeholder?: string;
  autoComplete?: string;
  required?: boolean;
}) {
  return (
    <label className="flex flex-col gap-1.5">
      <span className="text-ink text-[13px] font-medium">{label}</span>
      <input
        type={type}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        autoComplete={autoComplete}
        required={required}
        className={cn(
          "border-hairline bg-surface-card text-ink placeholder:text-ash",
          "focus:border-hairline-strong focus:ring-ring/50 w-full rounded-full border px-5 py-2.5 text-[14px] outline-none transition-all focus:ring-3"
        )}
      />
    </label>
  );
}

function GitHubIcon() {
  return (
    <svg viewBox="0 0 16 16" className="size-4" fill="currentColor" aria-hidden>
      <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0016 8c0-4.42-3.58-8-8-8z" />
    </svg>
  );
}
