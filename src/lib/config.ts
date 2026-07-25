import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db/client";
import { providerKeys, userSettings } from "@/db/schema";
import { decryptSecret, encryptSecret, maskSecret } from "@/lib/crypto";
import {
  PROVIDER_CATALOG,
  PROVIDER_IDS,
  type ProviderId,
  type ResolvedModelConfig,
} from "@/lib/ai/registry";

/**
 * Per-user model provider configuration, stored in Postgres.
 * API keys are encrypted at rest (AES-256-GCM); environment variables act as a
 * shared fallback when a user hasn't stored their own key. The client never
 * receives raw keys — only masked previews and presence flags.
 */

type ProviderRow = typeof providerKeys.$inferSelect;

async function providerRows(userId: string): Promise<ProviderRow[]> {
  return db.select().from(providerKeys).where(eq(providerKeys.userId, userId));
}

function rowFor(
  rows: ProviderRow[],
  provider: ProviderId
): ProviderRow | undefined {
  return rows.find((r) => r.provider === provider);
}

/** Stored (decrypted) key first, then env-var fallback. */
export function effectiveApiKey(
  provider: ProviderId,
  rows: ProviderRow[]
): { key: string; source: "stored" | "env" | "none" } {
  const row = rowFor(rows, provider);
  if (row?.encryptedKey) {
    try {
      return { key: decryptSecret(row.encryptedKey), source: "stored" };
    } catch {
      /* fall through to env */
    }
  }
  const env = process.env[PROVIDER_CATALOG[provider].apiKeyEnvVar]?.trim();
  if (env) return { key: env, source: "env" };
  return { key: "", source: "none" };
}

function providerModel(provider: ProviderId, rows: ProviderRow[]): string {
  return (
    rowFor(rows, provider)?.defaultModel?.trim() ||
    PROVIDER_CATALOG[provider].defaultModel
  );
}

export type ClientProviderState = {
  id: ProviderId;
  hasStoredKey: boolean;
  hasEnvKey: boolean;
  maskedKey: string;
  keySource: "stored" | "env" | "none";
  baseURL: string;
  defaultModel: string;
};

export async function getClientConfig(userId: string) {
  const rows = await providerRows(userId);
  const settings = (
    await db
      .select()
      .from(userSettings)
      .where(eq(userSettings.userId, userId))
      .limit(1)
  )[0];

  const providers = PROVIDER_IDS.map<ClientProviderState>((id) => {
    const row = rowFor(rows, id);
    const { key, source } = effectiveApiKey(id, rows);
    return {
      id,
      hasStoredKey: Boolean(row?.encryptedKey),
      hasEnvKey: Boolean(process.env[PROVIDER_CATALOG[id].apiKeyEnvVar]?.trim()),
      maskedKey: source === "none" ? "" : maskSecret(key),
      keySource: source,
      baseURL: row?.baseUrl ?? "",
      defaultModel: providerModel(id, rows),
    };
  });

  const activeProvider =
    (settings?.activeProvider as ProviderId | null) ??
    providers.find((p) => p.keySource !== "none")?.id ??
    null;
  const activeModel =
    settings?.activeModel ??
    (activeProvider ? providerModel(activeProvider, rows) : null);

  return { activeProvider, activeModel, providers };
}

/** Resolve which provider/model/key the agent should use for this user. */
export async function getActiveModelConfig(
  userId: string
): Promise<ResolvedModelConfig | null> {
  const rows = await providerRows(userId);
  const settings = (
    await db
      .select()
      .from(userSettings)
      .where(eq(userSettings.userId, userId))
      .limit(1)
  )[0];
  const active = settings?.activeProvider as ProviderId | null;

  const order: ProviderId[] = [];
  if (active) order.push(active);
  for (const id of PROVIDER_IDS) if (!order.includes(id)) order.push(id);

  for (const provider of order) {
    const { key } = effectiveApiKey(provider, rows);
    if (!key) continue;
    const modelId =
      (provider === active && settings?.activeModel?.trim()) ||
      providerModel(provider, rows);
    const baseURL = rowFor(rows, provider)?.baseUrl?.trim();
    return { provider, modelId, apiKey: key, ...(baseURL ? { baseURL } : {}) };
  }
  return null;
}

const providerConfigSchema = z.object({
  apiKey: z.string().optional(),
  baseURL: z.string().optional(),
  defaultModel: z.string().optional(),
});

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

export async function saveConfig(
  userId: string,
  input: SaveConfigInput
): Promise<void> {
  const rows = await providerRows(userId);

  for (const provider of PROVIDER_IDS) {
    const incoming = input.providers?.[provider];
    if (!incoming) continue;
    const existing = rowFor(rows, provider);

    // Resolve the key: undefined keeps existing, "" clears, value sets.
    let encryptedKey: string | null =
      existing?.encryptedKey ?? null;
    if (incoming.apiKey !== undefined) {
      const trimmed = incoming.apiKey.trim();
      encryptedKey = trimmed ? encryptSecret(trimmed) : null;
    }

    const baseUrl =
      incoming.baseURL !== undefined
        ? incoming.baseURL.trim() || null
        : existing?.baseUrl ?? null;
    const defaultModel =
      incoming.defaultModel !== undefined
        ? incoming.defaultModel.trim() || null
        : existing?.defaultModel ?? null;

    // No key and nothing else meaningful → remove the row.
    if (!encryptedKey && !baseUrl && !defaultModel) {
      if (existing) {
        await db
          .delete(providerKeys)
          .where(
            and(
              eq(providerKeys.userId, userId),
              eq(providerKeys.provider, provider)
            )
          );
      }
      continue;
    }

    await db
      .insert(providerKeys)
      .values({
        userId,
        provider,
        encryptedKey: encryptedKey ?? "",
        baseUrl,
        defaultModel,
      })
      .onConflictDoUpdate({
        target: [providerKeys.userId, providerKeys.provider],
        set: {
          encryptedKey: encryptedKey ?? "",
          baseUrl,
          defaultModel,
          updatedAt: new Date(),
        },
      });
  }

  // Active provider/model.
  if (input.activeProvider !== undefined || input.activeModel !== undefined) {
    await db
      .insert(userSettings)
      .values({
        userId,
        activeProvider: input.activeProvider ?? null,
        activeModel: input.activeModel ?? null,
      })
      .onConflictDoUpdate({
        target: userSettings.userId,
        set: {
          activeProvider: input.activeProvider ?? null,
          activeModel: input.activeModel ?? null,
          updatedAt: new Date(),
        },
      });
  }
}
