import { Button } from "@/components/ui/button";
import { AccountMenu } from "@/components/account-menu";
import { GitControls } from "@/components/git-controls";
import { ProjectSettings } from "@/components/project-settings";
import { ProjectSwitcher } from "@/components/project-switcher";
import { RunSuiteButton } from "@/components/run-suite-button";
import { Settings } from "lucide-react";
import Link from "next/link";

/**
 * Top navigation — Replicate `nav-bar`.
 * Cream canvas background, 1px bottom hairline, display wordmark,
 * fully-rounded (pill) app controls.
 */
export function TopNav({
  projectName = "Default",
  projectId,
  repoFullName,
}: {
  projectName?: string;
  projectId: string;
  repoFullName?: string;
}) {
  return (
    <header className="bg-canvas/80 border-hairline sticky top-0 z-20 flex h-14 shrink-0 items-center justify-between gap-3 border-b px-5 backdrop-blur-md">
      {/* Left: wordmark + project switcher + git controls */}
      <div className="flex min-w-0 items-center gap-2.5">
        <Link
          href="/"
          className="font-display text-ink hover:text-primary shrink-0 text-[18px] font-bold tracking-[-0.03em] transition-colors"
        >
          Zeno
        </Link>
        <span className="bg-hairline h-5 w-px shrink-0 rotate-12" aria-hidden />
        <ProjectSwitcher projectId={projectId} projectName={projectName} />
        {repoFullName && (
          <>
            <span className="bg-hairline h-5 w-px shrink-0 rotate-12" aria-hidden />
            <GitControls projectId={projectId} repoFullName={repoFullName} />
          </>
        )}
      </div>

      {/* Right: pill app controls */}
      <div className="flex shrink-0 items-center gap-1.5">
        <Button
          variant="ghost"
          className="text-body h-8 rounded-full px-3"
          nativeButton={false}
          render={<Link href="/setup" />}
        >
          <Settings className="size-4" />
          <span className="hidden sm:inline">Setup</span>
        </Button>
        <ProjectSettings projectId={projectId} />
        <RunSuiteButton projectId={projectId} />
        <span className="bg-hairline mx-1 h-5 w-px shrink-0" aria-hidden />
        <AccountMenu />
      </div>
    </header>
  );
}
