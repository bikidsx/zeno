import type { LocatorDescriptor, RecordedStep } from "@/lib/browser/session";

/**
 * Turn recorded browser steps into an idiomatic, human-editable Playwright spec.
 * Locators prefer role/name and other Playwright-recommended queries over brittle
 * CSS paths (see plan.md §7 "Selector strategy").
 */

function renderLocator(desc: LocatorDescriptor): string {
  switch (desc.type) {
    case "role":
      return `page.getByRole(${JSON.stringify(desc.role)}, { name: ${JSON.stringify(desc.name)} })`;
    case "placeholder":
      return `page.getByPlaceholder(${JSON.stringify(desc.value)})`;
    case "label":
      return `page.getByLabel(${JSON.stringify(desc.value)})`;
    case "text":
      return `page.getByText(${JSON.stringify(desc.value)})`;
    case "testid":
      return `page.getByTestId(${JSON.stringify(desc.value)})`;
    case "css":
      return `page.locator(${JSON.stringify(desc.value)})`;
  }
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function renderStep(step: RecordedStep): string {
  switch (step.kind) {
    case "goto":
      return `await page.goto(${JSON.stringify(step.url)});`;
    case "click":
      return `await ${renderLocator(step.locator)}.click();`;
    case "fill":
      return `await ${renderLocator(step.locator)}.fill(${JSON.stringify(step.value)});`;
    case "select":
      return `await ${renderLocator(step.locator)}.selectOption(${JSON.stringify(step.value)});`;
    case "expectVisible":
      return `await expect(${renderLocator(step.locator)}).toBeVisible();`;
    case "expectText":
      return `await expect(${renderLocator(step.locator)}).toContainText(${JSON.stringify(step.value)});`;
    case "expectUrl":
      return `await expect(page).toHaveURL(/${escapeRegExp(step.value)}/);`;
  }
}

export function generateSpec(title: string, steps: RecordedStep[]): string {
  const safeTitle = title.trim() || "generated test";
  const body =
    steps.length > 0
      ? steps.map((s) => "  " + renderStep(s)).join("\n")
      : "  // No steps were recorded.";

  return `import { test, expect } from "@playwright/test";

test(${JSON.stringify(safeTitle)}, async ({ page }) => {
${body}
});
`;
}
