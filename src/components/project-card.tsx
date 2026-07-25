"use client";

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Button } from "@/components/ui/button";
import {
  ArrowUpRight,
  GitBranch,
  Globe,
  Loader2,
  MoreHorizontal,
  Trash2,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

export type ProjectCardData = {
  id: string;
  name: string;
  baseUrl: string | null;
  repoConnectionId: string | null;
  updatedAt: string | Date;
};

// A deterministic warm gradient per project id so each monogram feels distinct
// while staying inside the brand's orange→pink family.
const GRADIENTS = [
  "from-[#ea2804] to-[#ff6a3d]",
  "from-[#ff6a3d] to-[#f4a8a0]",
  "from-[#c01f00] to-[#ea2804]",
  "from-[#ea2804] to-[#f4a8a0]",
  "from-[#202020] to-[#575757]",
];

function gradientFor(id: string): string {
  let sum = 0;
  for (let i = 0; i < id.length; i++) sum += id.charCodeAt(i);
  return GRADIENTS[sum % GRADIENTS.length];
}

export function ProjectCard({ project }: { project: ProjectCardData }) {
  const router = useRouter();
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const monogram = project.name.trim()[0]?.toUpperCase() ?? "•";
  const updated = new Date(project.updatedAt).toLocaleDateString();

  async function onDelete() {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/projects/${project.id}`, {
        method: "DELETE",
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as {
          error?: string;
        };
        throw new Error(body.error ?? "Could not delete project.");
      }
      setConfirmOpen(false);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <article className="group border-hairline bg-surface-card relative flex flex-col rounded-[12px] border p-5 transition-all duration-200 hover:-translate-y-0.5 hover:border-hairline-strong/25 hover:shadow-[0px_10px_30px_rgba(32,32,32,0.10)]">
      {/* Full-card click target sits beneath the interactive controls. */}
      <Link
        href={`/project/${project.id}`}
        aria-label={`Open ${project.name}`}
        className="absolute inset-0 z-0 rounded-[12px]"
      />

      {/* Header row: monogram + name + menu */}
      <div className="relative z-10 flex items-start gap-3">
        <div
          className={`bg-gradient-to-br ${gradientFor(
            project.id
          )} font-display text-on-primary flex size-11 shrink-0 items-center justify-center rounded-[10px] text-[20px] font-bold shadow-[0px_2px_8px_rgba(32,32,32,0.12)]`}
          aria-hidden
        >
          {monogram}
        </div>
        <div className="min-w-0 flex-1">
          <h2 className="text-ink truncate text-[16px] font-semibold tracking-[-0.01em]">
            {project.name}
          </h2>
          <p className="text-mute mt-0.5 text-[12px]">Updated {updated}</p>
        </div>

        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <button
                type="button"
                aria-label="Project actions"
                onClick={(e) => e.stopPropagation()}
                className="text-mute hover:bg-surface-bone hover:text-ink relative z-10 -mr-1.5 -mt-1 flex size-8 shrink-0 items-center justify-center rounded-full opacity-0 transition-all group-hover:opacity-100 focus-visible:opacity-100 data-[popup-open]:opacity-100"
              />
            }
          >
            <MoreHorizontal className="size-4" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem
              variant="destructive"
              onClick={() => setConfirmOpen(true)}
            >
              <Trash2 className="size-4" />
              Delete project
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      {/* Target metadata */}
      <div className="text-charcoal relative z-10 mt-4 flex-1 text-[13px]">
        {project.repoConnectionId ? (
          <div className="flex items-center gap-1.5">
            <GitBranch className="text-ash size-3.5 shrink-0" />
            <span className="font-mono">connected repo</span>
          </div>
        ) : project.baseUrl ? (
          <div className="flex items-center gap-1.5">
            <Globe className="text-ash size-3.5 shrink-0" />
            <span className="truncate font-mono">{project.baseUrl}</span>
          </div>
        ) : (
          <span className="text-ash">No target set</span>
        )}
      </div>

      {/* Footer: status pill + hover arrow */}
      <div className="relative z-10 mt-5 flex items-center justify-between">
        <span className="bg-badge-success text-on-dark inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-medium">
          <span className="size-1.5 rounded-full bg-current" aria-hidden />
          ready
        </span>
        <ArrowUpRight className="text-primary size-4 -translate-x-1 opacity-0 transition-all group-hover:translate-x-0 group-hover:opacity-100" />
      </div>

      {/* Delete confirmation */}
      <Dialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete “{project.name}”?</DialogTitle>
            <DialogDescription>
              This permanently removes the project, its settings, and its
              on-disk test files. This action cannot be undone.
            </DialogDescription>
          </DialogHeader>
          {error && (
            <p className="text-destructive text-[13px]">{error}</p>
          )}
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setConfirmOpen(false)}
              disabled={busy}
            >
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={onDelete}
              disabled={busy}
            >
              {busy && <Loader2 className="size-4 animate-spin" />}
              Delete project
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </article>
  );
}
