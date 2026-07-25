import { promises as fs } from "node:fs";
import path from "node:path";
import { z } from "zod";
import {
  PROVIDER_CATALOG,
  PROVIDER_IDS,
  type ProviderId,
  type ResolvedModelConfig,
} from "@/lib/ai/registry";

/**
 * Local configuration persistence (see plan.md §5).
 *
 * Secrets live in a gitignored file under the data dir. Keys may also come from
 * the environment; env keys take precedence as a fallback when nothing is stored.
 * The client never receives raw keys — only masked previews and presence flags.
 */

const providerConfigSchema = z.object({
  apiKey: z.string().optional(),
  baseURL: z.string().optional(),
  defaultModel: z.string().optional(),
});

const configSchema = z.object({
  activeProvider: z.enum(["openai", "google"]).nullable().optional(),
  activeModel: z.string().nullable().optional(),
  providers: z
    .object({
      openai: providerConfigSchema.optional(),
      google: providerConfigSchema.optional(),
    })
    .default({}),
});

export type ProviderConfig = z.infer<typeof providerConfigSchema>;
export type StoredConfig = z.infer<typeof configSchema>;

const EMPTY_CONFIG: StoredConfig = { providers: {} };

function dataDir(): string {
  return process.env.E2E_DATA_DIR || path.join(process.cwd(), ".e2e");
}

function configPath(): string {
  return path.join(dataDir(), "config.local.json");
}

export async function readConfig(): Promise<StoredConfig> {
  try {
    const raw = await fs.readFile(configPath(), "utf8");
    const parsed = configSchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : EMPTY_CONFIG;
  } catch {
    // File missing / unreadable → treat as empty config.
    return EMPTY_CONFIG;
  }
}

export async function writeConfig(config: StoredConfig): Promise<void> {
  const validated = configSchema.parse(config);
  await fs.mkdir(dataDir(), { recursive: true });
  await fs.writeFile(
    configPath(),
    JSON.stringify(validated, null, 2) + "\n",
    { encoding: "utf8", mode: 0o600 }
  );
}

/** Stored key first, then env-var fallback. */
export function effectiveApiKey(
  providerId: ProviderId,
  config: StoredConfig
): { key: string; source: "stored" | "env" | "none" } {
  const stored = config.providers?.[providerId]?.apiKey?.trim();
  if (stored) return { key: stored, source: "stored" };
  const env = process.env[PROVIDER_CATALOG[providerId].apiKeyEnvVar]?.trim();
  if (env) return { key: env, source: "env" };
  return { key: "", source: "none" };
}

export function maskKey(key: string): string {
  if (!key) return "";
  if (key.length <= 8) return "•".repeat(key.length);
  return `${key.slice(0, 3)}…${key.slice(-4)}`;
}

/** A provider's chosen model: explicit default, else catalog default. */
function providerModel(providerId: ProviderId, config: StoredConfig): string {
  return (
    config.providers?.[providerId]?.defaultModel?.trim() ||
    PROVIDER_CATALOG[providerId].defaultModel
  );
}

/**
 * Client-safe view of config — no raw keys. Includes the catalog so the UI can
 * render provider/model options without a second request.
 */
export type ClientProviderState = {
  id: ProviderId;
  hasStoredKey: boolean;
  hasEnvKey: boolean;
  maskedKey: string;
  keySource: "stored" | "env" | "none";
  baseURL: string;
  defaultModel: string;
};

export async function getClientConfig() {
  const config = await readConfig();

  const providers = PROVIDER_IDS.map<ClientProviderState>((id) => {
    const stored = config.providers?.[id];
    const { key, source } = effectiveApiKey(id, config);
    return {
      id,
      hasStoredKey: Boolean(stored?.apiKey?.trim()),
      hasEnvKey: Boolean(
        process.env[PROVIDER_CATALOG[id].apiKeyEnvVar]?.trim()
      ),
      maskedKey: source === "none" ? "" : maskKey(key),
      keySource: source,
      baseURL: stored?.baseURL ?? "",
      defaultModel: providerModel(id, config),
    };
  });

  // Pick a sensible active provider: stored choice, else first with a key.
  const activeProvider =
    config.activeProvider ??
    providers.find((p) => p.keySource !== "none")?.id ??
    null;
  const activeModel =
    config.activeModel ??
    (activeProvider ? providerModel(activeProvider, config) : null);

  return { activeProvider, activeModel, providers };
}

/**
 * Resolve which provider/model/key the agent should use right now.
 * Returns null when no usable key is configured.
 */
export async function getActiveModelConfig(): Promise<ResolvedModelConfig | null> {
  const config = await readConfig();

  const candidateOrder: ProviderId[] = [];
  if (config.activeProvider) candidateOrder.push(config.activeProvider);
  for (const id of PROVIDER_IDS) {
    if (!candidateOrder.includes(id)) candidateOrder.push(id);
  }

  for (const provider of candidateOrder) {
    const { key } = effectiveApiKey(provider, config);
    if (!key) continue;
    const modelId =
      (provider === config.activeProvider && config.activeModel?.trim()) ||
      providerModel(provider, config);
    const baseURL = config.providers?.[provider]?.baseURL?.trim();
    return { provider, modelId, apiKey: key, ...(baseURL ? { baseURL } : {}) };
  }

  return null;
}

/**
 * Input shape accepted from the client when saving. For each provider, `apiKey`:
 *   - `undefined` → leave existing key untouched
 *   - `""`        → clear the stored key
 *   - value       → set/replace the stored key
 */
export const saveConfigInputSchema = z.object({
  activeProvider: z.enum(["openai", "google"]).nullable().optional(),
  activeModel: z.string().nullable().optional(),
  providers: z
    .object({
      openai: providerConfigSchema.optional(),
      google: providerConfigSchema.optional(),
    })
    .default({}),
});
export type SaveConfigInput = z.infer<typeof saveConfigInputSchema>;

export async function saveConfig(input: SaveConfigInput): Promise<void> {
  const current = await readConfig();
  const next: StoredConfig = {
    activeProvider:
      input.activeProvider !== undefined
        ? input.activeProvider
        : current.activeProvider,
    activeModel:
      input.activeModel !== undefined ? input.activeModel : current.activeModel,
    providers: { ...current.providers },
  };

  for (const id of PROVIDER_IDS) {
    const incoming = input.providers?.[id];
    if (!incoming) continue;
    const existing = current.providers?.[id] ?? {};
    const merged: ProviderConfig = { ...existing };

    if (incoming.apiKey !== undefined) {
      const trimmed = incoming.apiKey.trim();
      if (trimmed) merged.apiKey = trimmed;
      else delete merged.apiKey;
    }
    if (incoming.baseURL !== undefined) {
      const trimmed = incoming.baseURL.trim();
      if (trimmed) merged.baseURL = trimmed;
      else delete merged.baseURL;
    }
    if (incoming.defaultModel !== undefined) {
      const trimmed = incoming.defaultModel.trim();
      if (trimmed) merged.defaultModel = trimmed;
      else delete merged.defaultModel;
    }

    next.providers[id] = merged;
  }

  await writeConfig(next);
}
