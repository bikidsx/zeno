"use client";

import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Button } from "@/components/ui/button";
import { Check, ChevronDown, Loader2, Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";

type Project = { id: string; name: string; baseUrl: string };

export function ProjectSwitcher({
  projectId,
  projectName,
}: {
  projectId: string;
  projectName: string;
}) {
  const router = useRouter();
  const [projects, setProjects] = useState<Project[]>([]);
  const [creating, setCreating] = useState(false);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [name, setName] = useState("");
  const [baseUrl, setBaseUrl] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const loadProjects = useCallback(async () => {
    try {
      const res = await fetch("/api/projects");
      const data = await res.json();
      setProjects(data.projects ?? []);
    } catch {
      setProjects([]);
    }
  }, []);

  useEffect(() => {
    loadProjects();
  }, [loadProjects]);

  const switchTo = useCallback(
    (id: string) => {
      if (id === projectId) return;
      router.push(`/?project=${encodeURIComponent(id)}`);
    },
    [projectId, router]
  );

  const create = useCallback(async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/projects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, baseUrl: baseUrl || undefined }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Failed to create project.");
      setDialogOpen(false);
      setName("");
      setBaseUrl("");
      router.push(`/?project=${encodeURIComponent(data.project.id)}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to create project.");
    } finally {
      setBusy(false);
    }
  }, [name, baseUrl, router]);

  return (
    <>
      <DropdownMenu open={creating} onOpenChange={setCreating}>
        <DropdownMenuTrigger
          render={
            <button
              type="button"
              className="text-body hover:bg-hairline-soft flex items-center gap-1.5 rounded-[6px] px-2 py-1 text-sm transition-colors"
            />
          }
        >
          <span className="bg-cyan size-2 rounded-full" aria-hidden />
          {projectName}
          <ChevronDown className="text-mute size-3.5" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="min-w-56">
          <DropdownMenuGroup>
            <DropdownMenuLabel className="eyebrow">Projects</DropdownMenuLabel>
            {projects.map((p) => (
              <DropdownMenuItem
                key={p.id}
                onClick={() => switchTo(p.id)}
                className="flex items-center justify-between gap-2"
              >
                <span className="truncate">{p.name}</span>
                {p.id === projectId && <Check className="text-link size-3.5" />}
              </DropdownMenuItem>
            ))}
          </DropdownMenuGroup>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            onClick={() => {
              setError(null);
              setDialogOpen(true);
            }}
          >
            <Plus className="size-3.5" />
            New project
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="border-hairline bg-canvas-elevated max-w-md">
          <DialogHeader>
            <DialogTitle className="text-ink tracking-[-0.01em]">
              New project
            </DialogTitle>
          </DialogHeader>

          <div className="mb-3">
            <label className="text-ink mb-1.5 block text-[13px] font-medium">
              Name
            </label>
            <input
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && name.trim() && !busy) create();
              }}
              placeholder="Checkout flow"
              className={fieldClass}
            />
          </div>

          <div className="mb-4">
            <label className="text-ink mb-1.5 block text-[13px] font-medium">
              Base URL <span className="text-faint font-normal">optional</span>
            </label>
            <input
              value={baseUrl}
              onChange={(e) => setBaseUrl(e.target.value)}
              placeholder="https://app.example.com"
              className={`${fieldClass} font-mono`}
            />
          </div>

          {error && (
            <p className="text-destructive mb-3 text-[13px]">{error}</p>
          )}

          <div className="flex justify-end gap-2">
            <Button
              variant="ghost"
              className="text-body h-9 rounded-[6px] px-3"
              onClick={() => setDialogOpen(false)}
            >
              Cancel
            </Button>
            <Button
              className="bg-ink text-primary-foreground hover:bg-ink/90 h-9 rounded-[6px] px-4"
              onClick={create}
              disabled={busy || !name.trim()}
            >
              {busy && <Loader2 className="size-4 animate-spin" />}
              Create project
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}

const fieldClass =
  "border-hairline bg-canvas text-ink placeholder:text-faint focus:border-link/40 focus:ring-link/15 w-full rounded-[6px] border px-3 py-2 text-[13px] outline-none transition-all focus:ring-2";
