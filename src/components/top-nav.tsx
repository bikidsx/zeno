import { Button } from "@/components/ui/button";
import { ProjectSwitcher } from "@/components/project-switcher";
import { RunSuiteButton } from "@/components/run-suite-button";
import { Settings } from "lucide-react";
import Link from "next/link";

/**
 * Top navigation — Geist `nav-bar`.
 * Canvas background, 1px bottom hairline, black wordmark, 6px-square app controls.
 */
export function TopNav({
  projectName = "Default",
  projectId,
}: {
  projectName?: string;
  projectId: string;
}) {
  return (
    <header className="bg-canvas border-hairline flex h-14 shrink-0 items-center justify-between border-b px-6">
      {/* Left: wordmark + project switcher */}
      <div className="flex items-center gap-3">
        <span className="text-ink text-[17px] font-semibold tracking-[-0.04em]">
          e2e
        </span>
        <span className="bg-hairline h-4 w-px" aria-hidden />
        <ProjectSwitcher projectId={projectId} projectName={projectName} />
      </div>

      {/* Right: app controls (6px squares) */}
      <div className="flex items-center gap-2">
        <Button
          variant="ghost"
          className="text-body h-8 rounded-[6px] px-2.5"
          nativeButton={false}
          render={<Link href="/setup" />}
        >
          <Settings className="size-4" />
          Setup
        </Button>
        <RunSuiteButton projectId={projectId} />
      </div>
    </header>
  );
}
