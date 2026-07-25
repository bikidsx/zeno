import { AuthoringWorkspace } from "@/components/authoring-workspace";
import { TopNav } from "@/components/top-nav";
import { ensureDefaultProject, getProject } from "@/lib/projects";

// Depends on the filesystem (project scaffolding) → render dynamically.
export const dynamic = "force-dynamic";

export default async function Home({
  searchParams,
}: {
  searchParams: Promise<{ project?: string }>;
}) {
  const { project: requestedId } = await searchParams;
  const project =
    (requestedId ? await getProject(requestedId) : null) ??
    (await ensureDefaultProject());

  return (
    <div className="flex h-screen flex-col overflow-hidden">
      <TopNav projectName={project.name} projectId={project.id} />
      <AuthoringWorkspace
        key={project.id}
        projectId={project.id}
        baseUrl={project.baseUrl}
      />
    </div>
  );
}
