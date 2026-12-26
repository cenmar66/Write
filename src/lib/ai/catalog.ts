// Server-only: builds the live list of pickable models.
//
// Claude's models are the static list in models.ts. For every other provider
// we ask the provider itself which models are available (GET {baseUrl}/models)
// using that provider's key, and only fall back to the small curated lists in
// models.ts when the provider can't be reached. Local endpoints are asked the
// same way, each with its own address, so any model a local server has loaded
// or pulled (Ollama, llama-server, LM Studio, ...) shows up on its own.
import {
  CLOUD_PROVIDERS,
  cloudProvider,
  discoveredModel,
  MODELS,
  type CloudProvider,
  type LocalEndpoint,
  type ModelOption,
  type ProviderId,
} from "./models";

export type ProviderStatus = { id: ProviderId; label: string; keyEnv: string | null; configured: boolean };

export type ModelCatalog = {
  models: ModelOption[];
  providers: ProviderStatus[];
  /** Per local endpoint: whether it answered, so the UI can say so honestly. */
  endpointStatus: Record<string, "ok" | "unreachable">;
};

const CLOUD_TIMEOUT_MS = 6_000;
const LOCAL_TIMEOUT_MS = 3_500;
const MAX_LISTED = 80;

// Cloud model lists include speech, image and embedding models that can't
// write. Hide those; everything else the account can use stays pickable.
const NOT_WRITING = /(embedding|whisper|transcri|tts|audio|dall-e|image|moderation|realtime|search-preview|computer-use|codex|sora)/i;

export function providerBaseUrl(provider: ProviderId): string | undefined {
  const cloud = cloudProvider(provider);
  if (!cloud) return undefined;
  return (process.env[cloud.baseUrlEnv] ?? cloud.defaultBaseUrl).replace(/\/+$/, "");
}

/** Asks an OpenAI-compatible server which models it has. Null when it can't be asked. */
export async function fetchModelIds(baseUrl: string, apiKey: string | undefined, timeoutMs: number): Promise<string[] | null> {
  try {
    const res = await fetch(`${baseUrl.replace(/\/+$/, "")}/models`, {
      headers: apiKey ? { Authorization: `Bearer ${apiKey}` } : {},
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) return null;
    const data = (await res.json().catch(() => null)) as { data?: { id?: unknown }[] } | null;
    const ids = (data?.data ?? []).map((m) => m?.id).filter((id): id is string => typeof id === "string" && id.length > 0);
    return ids.length ? ids : null;
  } catch {
    return null;
  }
}

async function cloudModels(cloud: CloudProvider): Promise<ModelOption[]> {
  const baseUrl = providerBaseUrl(cloud.id)!;
  const live = await fetchModelIds(baseUrl, process.env[cloud.keyEnv], CLOUD_TIMEOUT_MS);
  const ids = (live ?? cloud.fallbackModels).filter((id) => !NOT_WRITING.test(id)).slice(0, MAX_LISTED);
  return ids.map((id) => discoveredModel(cloud.id, id, undefined, baseUrl));
}

export async function buildModelCatalog(endpoints: LocalEndpoint[]): Promise<ModelCatalog> {
  const endpointStatus: Record<string, "ok" | "unreachable"> = {};

  const cloudWork = CLOUD_PROVIDERS.filter((c) => !!process.env[c.keyEnv]).map((c) => cloudModels(c));
  const localWork = endpoints.map(async (endpoint) => {
    const ids = await fetchModelIds(endpoint.baseUrl, undefined, LOCAL_TIMEOUT_MS);
    endpointStatus[endpoint.id] = ids ? "ok" : "unreachable";
    // Local servers only list what they actually serve, so nothing is filtered:
    // pull a new model (any Kimi variant included) and it appears here.
    return (ids ?? []).slice(0, MAX_LISTED).map((id) => discoveredModel("local", id, endpoint, endpoint.baseUrl));
  });

  const [cloudGroups, localGroups] = await Promise.all([Promise.all(cloudWork), Promise.all(localWork)]);

  return {
    models: [...MODELS, ...cloudGroups.flat(), ...localGroups.flat()],
    providers: [
      { id: "anthropic", label: "Claude", keyEnv: "ANTHROPIC_API_KEY", configured: !!process.env.ANTHROPIC_API_KEY },
      ...CLOUD_PROVIDERS.map((c) => ({ id: c.id as ProviderId, label: c.label, keyEnv: c.keyEnv, configured: !!process.env[c.keyEnv] })),
      { id: "local" as ProviderId, label: "Local AI", keyEnv: null, configured: endpoints.length > 0 },
    ],
    endpointStatus,
  };
}
