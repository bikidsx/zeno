import { createOpenAI } from "@ai-sdk/openai";
import { createGoogleGenerativeAI } from "@ai-sdk/google";
import type { LanguageModel } from "ai";

/**
 * Multi-model provider layer (see plan.md §5).
 *
 * Adding a new provider = add a `ProviderId`, a `PROVIDER_CATALOG` entry, and a
 * `case` in `resolveModel`. The rest of the app stays provider-agnostic.
 *
 * Model IDs are a *curated* list plus a free-text override in the UI — providers
 * ship new model IDs faster than we can hardcode them, so users are never blocked.
 */

export type ProviderId = "openai" | "google";

export type ModelOption = {
  id: string;
  label: string;
  /** Short hint shown under the option (e.g. "fast", "reasoning"). */
  hint?: string;
};

export type ProviderCatalogEntry = {
  id: ProviderId;
  label: string;
  description: string;
  /** Environment variable checked as a fallback when no key is stored. */
  apiKeyEnvVar: string;
  /** Whether a custom base URL (proxy / compatible endpoint) is supported. */
  supportsBaseURL: boolean;
  /** Where users get an API key. */
  apiKeyUrl: string;
  keyPlaceholder: string;
  models: ModelOption[];
  defaultModel: string;
};

export const PROVIDER_CATALOG: Record<ProviderId, ProviderCatalogEntry> = {
  openai: {
    id: "openai",
    label: "OpenAI",
    description: "GPT models via the OpenAI API.",
    apiKeyEnvVar: "OPENAI_API_KEY",
    supportsBaseURL: true,
    apiKeyUrl: "https://platform.openai.com/api-keys",
    keyPlaceholder: "sk-…",
    models: [
      { id: "gpt-5.6", label: "gpt-5.6", hint: "strongest" },
      { id: "gpt-5.5-pro", label: "gpt-5.5-pro", hint: "reasoning" },
      { id: "gpt-5.5", label: "gpt-5.5", hint: "balanced" },
      { id: "gpt-5.3-codex", label: "gpt-5.3-codex", hint: "code" },
      { id: "o3", label: "o3", hint: "reasoning" },
    ],
    defaultModel: "gpt-5.5",
  },
  google: {
    id: "google",
    label: "Google Gemini",
    description: "Gemini models via the Google Generative AI API.",
    apiKeyEnvVar: "GOOGLE_GENERATIVE_AI_API_KEY",
    supportsBaseURL: true,
    apiKeyUrl: "https://aistudio.google.com/app/apikey",
    keyPlaceholder: "AIza…",
    models: [
      { id: "gemini-3-pro-preview", label: "gemini-3-pro-preview", hint: "strongest" },
      { id: "gemini-3.1-pro-preview", label: "gemini-3.1-pro-preview", hint: "reasoning" },
      { id: "gemini-3-flash", label: "gemini-3-flash", hint: "fast" },
      { id: "gemini-3.6-flash", label: "gemini-3.6-flash", hint: "fast" },
      { id: "gemini-3.5-flash", label: "gemini-3.5-flash", hint: "cheap" },
    ],
    defaultModel: "gemini-3-flash",
  },
};

export const PROVIDER_IDS = Object.keys(PROVIDER_CATALOG) as ProviderId[];

export function isProviderId(value: string): value is ProviderId {
  return value in PROVIDER_CATALOG;
}

/** Everything needed to instantiate a concrete language model. */
export type ResolvedModelConfig = {
  provider: ProviderId;
  modelId: string;
  apiKey: string;
  baseURL?: string;
};

/**
 * Resolve a configured provider/model into an AI SDK `LanguageModel`.
 * Throws if the API key is missing — callers should surface this to the user.
 */
export function resolveModel(cfg: ResolvedModelConfig): LanguageModel {
  if (!cfg.apiKey) {
    throw new Error(
      `Missing API key for provider "${cfg.provider}". Add one in Setup.`
    );
  }

  switch (cfg.provider) {
    case "openai": {
      const openai = createOpenAI({
        apiKey: cfg.apiKey,
        ...(cfg.baseURL ? { baseURL: cfg.baseURL } : {}),
      });
      return openai(cfg.modelId);
    }
    case "google": {
      const google = createGoogleGenerativeAI({
        apiKey: cfg.apiKey,
        ...(cfg.baseURL ? { baseURL: cfg.baseURL } : {}),
      });
      return google(cfg.modelId);
    }
    default: {
      // Exhaustiveness guard — a new ProviderId must be handled above.
      const _never: never = cfg.provider;
      throw new Error(`Unsupported provider: ${String(_never)}`);
    }
  }
}
