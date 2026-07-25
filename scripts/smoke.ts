/**
 * LLM-independent smoke test of the authoring machinery.
 * Drives the Playwright session directly, generates a spec, and writes it.
 * Run: bun scripts/smoke.ts
 */
import {
  actAssert,
  actNavigate,
  actSnapshot,
  closeSession,
  getSteps,
} from "@/lib/browser/session";
import { generateSpec } from "@/lib/agent/spec";
import { createProject, writeSpecFile } from "@/lib/projects";

const sid = "smoke-session";

const project = await createProject({
  name: "Smoke Test",
  baseUrl: "https://example.com",
});
console.log("• created project:", project.id);

const nav = await actNavigate(sid, "https://example.com");
console.log("• navigate:", nav);

const snap = await actSnapshot(sid);
console.log("• snapshot ok:", snap.ok);
console.log(snap.snapshot?.split("\n").slice(0, 6).join("\n"));

// Grab the first ref from the snapshot (example.com has a "More information" link).
const refMatch = snap.snapshot?.match(/\[ref=(e\d+)\]/);
const ref = refMatch?.[1];
console.log("• first ref:", ref);

const urlAssert = await actAssert(sid, "url", { value: "example.com" });
console.log("• assert url:", urlAssert);

if (ref) {
  const visAssert = await actAssert(sid, "visible", { ref });
  console.log("• assert visible:", visAssert);
}

const steps = getSteps(sid);
console.log("• recorded steps:", steps.length);

const code = generateSpec("example.com loads and shows a link", steps);
console.log("\n--- generated spec ---\n" + code + "----------------------\n");

const written = await writeSpecFile(project.id, "smoke example", code);
console.log("• wrote spec:", written.path);

await closeSession(sid);
console.log("• session closed");

// Emit the project id so the shell can run the spec.
console.log("PROJECT_ID=" + project.id);
