import { AuthForm } from "@/components/auth-form";
import { getSessionUser } from "@/lib/session-user";
import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

export default async function SignUpPage() {
  if (await getSessionUser()) redirect("/");
  const githubEnabled =
    !!process.env.GITHUB_CLIENT_ID && !!process.env.GITHUB_CLIENT_SECRET;
  return (
    <div className="bg-canvas flex min-h-screen items-center justify-center px-6">
      <AuthForm mode="sign-up" githubEnabled={githubEnabled} />
    </div>
  );
}
