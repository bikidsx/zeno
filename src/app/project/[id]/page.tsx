import { AuthoringWorkspace } from "@/components/authoring-workspace";
import { TopNav } from "@/components/top-nav";
import { ensureProjectScaffold } from "@/lib/projects";
import { getProjectWithRepo } from "@/lib/projects-db";
import { getSessionUser } from "@/lib/session-user";
import { notFound, redirect } from "next/navigation";

export const dynamic = "force-dynamic";

export default async function ProjectPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const user = await getSessionUser();
  if (!user) redirect("/sign-in");

  const { id } = await params;
  const owned = await getProjectWithRepo(user.id, id);
  if (!owned) notFound();

  const { project, repo } = owned;
  await ensureProjectScaffold(project.id, project.name, project.baseUrl);

  return (
    <div className="flex h-screen flex-col overflow-hidden">
      <TopNav
        projectName={project.name}
        projectId={project.id}
        repoFullName={repo?.repoFullName}
      />
      <AuthoringWorkspace
        key={project.id}
        projectId={project.id}
        baseUrl={project.baseUrl}
      />
    </div>
  );
}
