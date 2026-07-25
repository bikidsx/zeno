"use client";

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Check, ChevronDown, LayoutGrid, Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";

type Project = { id: string; name: string };

export function ProjectSwitcher({
  projectId,
  projectName,
}: {
  projectId: string;
  projectName: string;
}) {
  const router = useRouter();
  const [projects, setProjects] = useState<Project[]>([]);

  useEffect(() => {
    (async () => {
      try {
        const res = await fetch("/api/projects");
        const data = await res.json();
        setProjects(data.projects ?? []);
      } catch {
        setProjects([]);
      }
    })();
  }, []);

  const switchTo = useCallback(
    (id: string) => {
      if (id !== projectId) router.push(`/project/${id}`);
    },
    [projectId, router]
  );

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <button
            type="button"
            className="text-ink hover:bg-surface-bone data-[popup-open]:bg-surface-bone flex items-center gap-1.5 rounded-full px-2.5 py-1.5 text-sm font-medium transition-colors"
          />
        }
      >
        <span className="bg-badge-success size-2 rounded-full" aria-hidden />
        <span className="max-w-[180px] truncate">{projectName}</span>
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
        <DropdownMenuItem onClick={() => router.push("/")}>
          <LayoutGrid className="size-3.5" />
          All projects
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => router.push("/project/new")}>
          <Plus className="size-3.5" />
          New project
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
