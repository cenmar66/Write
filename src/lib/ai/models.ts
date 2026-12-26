// The AI models you can pick from. Shared by the settings screen and the server.
//
// Claude models are listed here directly. Every other provider (OpenAI, DeepSeek,
// Sakana Fugu, Moonshot/Kimi, and your own local endpoints) is discovered live:
// the server asks the provider which models your key can use and builds the list
// from the answer (see src/lib/ai/catalog.ts), falling back to the small curated
// lists below only when a provider can't be reached.
//
// A picked model is stored as one string (user_settings.ai_model):
//   Claude:        "claude-opus-5-6"            (the model id itself)
//   Cloud:         "openai::gpt-5.4"            (provider::model)
//   Local:         "local::spark-ollama::qwen3-vl:32b"  (local::endpoint::model)
// Model ids may contain single colons (Ollama tags do), so "::" is the separator.

export type ProviderId = "anthropic" | "openai" | "deepseek" | "sakana" | "moonshot" | "local";

export type ModelOption = {
  /** Unique selection id, as stored in user_settings.ai_model. */
  id: string;
  /** The model id the provider's API expects. Same as `id` for Claude. */
  modelId: string;
  provider: ProviderId;
  label: string;
  short: string;
  blurb: string;
  cost: string;
  /** Whether the API can retry a declined request on another model for us. */
  serverFallback: boolean;
  /** OpenAI-compatible base URL (no trailing slash). Set for non-Claude models. */
  baseUrl?: string;
  /** For local models: which endpoint serves this model. */
  endpointId?: string;
  endpointName?: string;
};

export const PROVIDER_LABELS: Record<ProviderId, string> = {
  anthropic: "Claude",
  openai: "OpenAI",
  deepseek: "DeepSeek",
  sakana: "Sakana Fugu",
  moonshot: "Moonshot (Kimi)",
  local: "Local AI",
};

export const MODELS: ModelOption[] = [
  {
    id: "claude-opus-5-6",
    modelId: "claude-opus-5-6",
    provider: "anthropic",
    label: "Claude Opus 5.6",
    short: "Opus",
    blurb: "Best all-round writer. The default.",
    cost: "~2¢ per edit",
    serverFallback: true,
  },
  {
    id: "claude-sonnet-5-6",
    modelId: "claude-sonnet-5-6",
    provider: "anthropic",
    label: "Claude Sonnet 5.6",
    short: "Sonnet",
    blurb: "Fast and sharp at half the price.",
    cost: "~1¢ per edit",
    serverFallback: true,
  },
  {
    id: "claude-opus-5-5",
    modelId: "claude-opus-5-5",
    provider: "anthropic",
    label: "Claude Opus 5.5",
    short: "Opus",
    blurb: "Last generation's flagship writer.",
    cost: "~2¢ per edit",
    serverFallback: true,
  },
  {
    id: "claude-sonnet-5-5",
    modelId: "claude-sonnet-5-5",
    provider: "anthropic",
    label: "Claude Sonnet 5.5",
    short: "Sonnet",
    blurb: "Fast and sharp at half the price.",
    cost: "~1¢ per edit",
    serverFallback: true,
  },
  {
    id: "claude-haiku-5-5",
    modelId: "claude-haiku-5-5",
    provider: "anthropic",
    label: "Claude Haiku 5.5",
    short: "Haiku",
    blurb: "Fastest and cheapest. Great for quick fixes.",
    cost: "a fraction of a cent",
    serverFallback: false,
  },
  {
    id: "claude-fable-5-2",
    modelId: "claude-fable-5-2",
    provider: "anthropic",
    label: "Claude Fable 5.2",
    short: "Fable",
    blurb: "Anthropic's most capable model. Slower, premium price.",
    cost: "~4¢ per edit",
    serverFallback: true,
  },
  {
    id: "claude-fable-5-1",
    modelId: "claude-fable-5-1",
    provider: "anthropic",
    label: "Claude Fable 5.1",
    short: "Fable",
    blurb: "Previous most-capable model. Premium price.",
    cost: "~5¢ per edit",
    serverFallback: true,
  },
];

export const DEFAULT_MODEL = "claude-opus-5-6";

// ---- Cloud providers (all OpenAI-compatible) --------------------------------

export type CloudProvider = {
  id: Exclude<ProviderId, "anthropic" | "local">;
  label: string;
  /** Environment variable holding the API key. */
  keyEnv: string;
  /** Optional environment variable overriding the base URL. */
  baseUrlEnv: string;
  defaultBaseUrl: string;
  /** Used only when the live model list can't be fetched. */
  fallbackModels: string[];
  /** Whether the API accepts response_format { type: "json_object" }. */
  jsonMode: boolean;
  /** Newer OpenAI models want max_completion_tokens; the rest take max_tokens. */
  tokenParam: "max_completion_tokens" | "max_tokens";
};

export const CLOUD_PROVIDERS: CloudProvider[] = [
  {
    id: "openai",
    label: "OpenAI",
    keyEnv: "OPENAI_API_KEY",
    baseUrlEnv: "OPENAI_BASE_URL",
    defaultBaseUrl: "https://api.openai.com/v1",
    fallbackModels: ["gpt-6.2-sol", "gpt-6.1-terra", "gpt-5.4", "gpt-5.2"],
    jsonMode: true,
    tokenParam: "max_completion_tokens",
  },
  {
    id: "deepseek",
    label: "DeepSeek",
    keyEnv: "DEEPSEEK_API_KEY",
    baseUrlEnv: "DEEPSEEK_BASE_URL",
    defaultBaseUrl: "https://api.deepseek.com",
    fallbackModels: ["deepseek-chat", "deepseek-reasoner"],
    jsonMode: true,
    tokenParam: "max_tokens",
  },
  {
    id: "sakana",
    label: "Sakana Fugu",
    keyEnv: "SAKANA_API_KEY",
    baseUrlEnv: "SAKANA_BASE_URL",
    defaultBaseUrl: "https://api.sakana.ai/v1",
    fallbackModels: ["fugu-max"],
    jsonMode: false,
    tokenParam: "max_tokens",
  },
  {
    id: "moonshot",
    label: "Moonshot (Kimi)",
    keyEnv: "MOONSHOT_API_KEY",
    baseUrlEnv: "MOONSHOT_BASE_URL",
    defaultBaseUrl: "https://api.moonshot.ai/v1",
    fallbackModels: ["kimi-k3", "kimi-k2.6", "kimi-k2.5", "moonshot-v1-32k", "moonshot-v1-8k"],
    jsonMode: true,
    tokenParam: "max_tokens",
  },
];

export function cloudProvider(id: ProviderId): CloudProvider | undefined {
  return CLOUD_PROVIDERS.find((p) => p.id === id);
}

// ---- Local endpoints ----------------------------------------------------------

export type LocalEndpoint = {
  id: string;
  name: string;
  /** OpenAI-compatible base URL, e.g. http://192.168.1.159:11434/v1 */
  baseUrl: string;
};

/** Starting points, stored per user and editable in Settings. */
export const DEFAULT_LOCAL_ENDPOINTS: LocalEndpoint[] = [
  { id: "spark-ollama", name: "Spark Ollama", baseUrl: "http://192.168.1.159:11434/v1" },
  { id: "spark-llama-server", name: "Spark llama-server", baseUrl: "http://192.168.1.159:11435/v1" },
  { id: "mac-local", name: "Mac local", baseUrl: "http://localhost:11434/v1" },
];

/** URL-safe id for a local endpoint, from its display name. */
export function slugifyEndpointId(name: string): string {
  return (
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "") || "endpoint"
  );
}

/**
 * Cleans up whatever is stored in user_settings.ai_local_endpoints.
 * null/absent means "never set" and yields the presets; an empty array is a
 * real choice (all endpoints removed) and stays empty.
 */
export function normalizeLocalEndpoints(raw: unknown): LocalEndpoint[] {
  if (raw === null || raw === undefined) return DEFAULT_LOCAL_ENDPOINTS.map((e) => ({ ...e }));
  if (!Array.isArray(raw)) return DEFAULT_LOCAL_ENDPOINTS.map((e) => ({ ...e }));
  const seen = new Set<string>();
  const out: LocalEndpoint[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const { id, name, baseUrl } = item as { id?: unknown; name?: unknown; baseUrl?: unknown };
    if (typeof name !== "string" || typeof baseUrl !== "string") continue;
    const url = baseUrl.trim().replace(/\/+$/, "");
    if (!/^https?:\/\/\S+$/.test(url)) continue;
    let cleanId = typeof id === "string" && /^[a-z0-9][a-z0-9-]*$/.test(id) ? id : slugifyEndpointId(name);
    while (seen.has(cleanId)) cleanId = `${cleanId}-2`;
    seen.add(cleanId);
    out.push({ id: cleanId, name: name.trim().slice(0, 60) || cleanId, baseUrl: url });
  }
  return out;
}

// ---- Selection ids ------------------------------------------------------------

export function selectionId(provider: ProviderId, modelId: string, endpointId?: string): string {
  if (provider === "anthropic") return modelId;
  if (provider === "local") return `local::${endpointId ?? ""}::${modelId}`;
  return `${provider}::${modelId}`;
}

export function parseSelectionId(id: string): { provider: ProviderId; modelId: string; endpointId?: string } | null {
  if (!id.includes("::")) {
    return MODELS.some((m) => m.id === id) ? { provider: "anthropic", modelId: id } : null;
  }
  const parts = id.split("::");
  const provider = parts[0] as ProviderId;
  if (provider === "local") {
    const modelId = parts.slice(2).join("::");
    return parts[1] && modelId ? { provider, modelId, endpointId: parts[1] } : null;
  }
  if (cloudProvider(provider)) {
    const modelId = parts.slice(1).join("::");
    return modelId ? { provider, modelId } : null;
  }
  return null;
}

function shortName(modelId: string): string {
  return modelId.length > 24 ? `${modelId.slice(0, 23)}…` : modelId;
}

/** Builds the display option for a discovered (non-Claude) model. */
export function discoveredModel(provider: ProviderId, modelId: string, endpoint?: LocalEndpoint, baseUrl?: string): ModelOption {
  return {
    id: selectionId(provider, modelId, endpoint?.id),
    modelId,
    provider,
    label: modelId,
    short: shortName(modelId),
    blurb: endpoint ? endpoint.name : PROVIDER_LABELS[provider],
    cost: provider === "local" ? "free · your hardware" : "pay per token",
    serverFallback: false,
    baseUrl,
    endpointId: endpoint?.id,
    endpointName: endpoint?.name,
  };
}

export function findModel(id: string | null | undefined): ModelOption {
  const known = MODELS.find((m) => m.id === id);
  if (known) return known;
  // A discovered model picked earlier: rebuild a display option from its id so
  // the picker can show it before the live catalog loads. The server resolves
  // the real endpoint/base URL when generating (see loadAiSettings).
  const parsed = id ? parseSelectionId(id) : null;
  if (parsed && parsed.provider !== "anthropic") {
    return discoveredModel(parsed.provider, parsed.modelId, parsed.endpointId ? { id: parsed.endpointId, name: parsed.endpointId, baseUrl: "" } : undefined);
  }
  return MODELS.find((m) => m.id === DEFAULT_MODEL)!;
}
