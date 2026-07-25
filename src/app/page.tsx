import { AccountMenu } from "@/components/account-menu";
import { ProjectCard } from "@/components/project-card";
import { listProjects } from "@/lib/projects-db";
import { getSessionUser } from "@/lib/session-user";
import { GitBranch, Plus } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

export default async function Home() {
  const user = await getSessionUser();
  if (!user) redirect("/sign-in");

  const projects = await listProjects(user.id);
  const count = projects.length;

  return (
    <div className="bg-canvas flex min-h-screen flex-col">
      {/* nav-bar — full-bleed cream, single hairline bottom border */}
      <header className="border-hairline bg-canvas/80 sticky top-0 z-20 flex h-14 items-center justify-between border-b px-6 backdrop-blur-md sm:px-10 lg:px-16">
        <span className="font-display text-ink text-[20px] font-bold tracking-[-0.03em]">
          Zeno
        </span>
        <AccountMenu />
      </header>

      <main className="mx-auto w-full max-w-[1600px] flex-1 px-6 py-14 sm:px-10 lg:px-16">
        {/* Hero header */}
        <div className="flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
          <div className="max-w-2xl">
            <p className="eyebrow mb-3">Projects</p>
            <h1 className="display-xl text-ink">Your test projects</h1>
            <p className="text-body mt-4 max-w-md text-[17px] leading-relaxed">
              Describe a flow in plain language, watch AI drive a real browser,
              and ship a runnable Playwright spec.
            </p>
          </div>
          {/* button-primary — the single orange stamp on this view */}
          <Link
            href="/project/new"
            className="bg-primary text-on-primary hover:bg-primary-deep inline-flex h-11 shrink-0 items-center gap-2 rounded-full px-6 text-sm font-semibold shadow-[0px_4px_16px_rgba(234,40,4,0.25)] transition-colors"
          >
            <Plus className="size-4" />
            New project
          </Link>
        </div>

        {/* Count row + hairline */}
        <div className="border-hairline mt-10 flex items-center justify-between border-b pb-4">
          <span className="text-charcoal text-[13px] font-medium">
            {count === 0
              ? "No projects yet"
              : `${count} project${count === 1 ? "" : "s"}`}
          </span>
        </div>

        {count === 0 ? (
          <EmptyState />
        ) : (
          <div className="mt-6 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            <NewProjectCard />
            {projects.map((p) => (
              <ProjectCard
                key={p.id}
                project={{
                  id: p.id,
                  name: p.name,
                  baseUrl: p.baseUrl,
                  repoConnectionId: p.repoConnectionId,
                  updatedAt: p.updatedAt,
                }}
              />
            ))}
          </div>
        )}
      </main>
    </div>
  );
}

function NewProjectCard() {
  return (
    <Link
      href="/project/new"
      className="group border-hairline text-mute hover:border-primary/50 hover:text-primary flex min-h-[184px] flex-col items-center justify-center gap-2.5 rounded-[12px] border border-dashed transition-colors"
    >
      <span className="border-hairline bg-surface-card text-mute group-hover:border-primary/40 group-hover:text-primary flex size-11 items-center justify-center rounded-full border transition-colors">
        <Plus className="size-5" />
      </span>
      <span className="text-[13px] font-semibold">New project</span>
    </Link>
  );
}

function EmptyState() {
  return (
    <div className="border-hairline bg-surface-bone mt-6 flex flex-col items-center justify-center rounded-[16px] border py-24 text-center">
      <div className="border-hairline bg-surface-card mb-6 flex size-16 items-center justify-center rounded-[12px] border">
        <GitBranch className="text-mute size-7" />
      </div>
      <h2 className="display-md text-ink">Create your first project</h2>
      <p className="text-body mt-3 max-w-sm text-[15px] leading-6">
        Connect a GitHub repo or point at a URL, then author end-to-end tests
        with AI.
      </p>
      <Link
        href="/project/new"
        className="bg-primary text-on-primary hover:bg-primary-deep mt-7 inline-flex h-11 items-center gap-2 rounded-full px-6 text-sm font-semibold shadow-[0px_4px_16px_rgba(234,40,4,0.25)] transition-colors"
      >
        <Plus className="size-4" />
        New project
      </Link>
    </div>
  );
}
