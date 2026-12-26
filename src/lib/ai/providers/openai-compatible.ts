// One adapter for every OpenAI-compatible API: OpenAI, DeepSeek, Sakana Fugu,
// Moonshot (Kimi) and local servers (Ollama, llama-server, LM Studio, ...).
// They all speak POST {baseUrl}/chat/completions, so the differences are just
// the base URL, the API key and a couple of request quirks, all carried on the
// ModelOption the catalog built (see src/lib/ai/catalog.ts).
//
// Server-only: reads API keys from the environment. Local endpoints need no key.
import { cloudProvider, PROVIDER_LABELS, type ModelOption } from "../models";
import type { Provider, TextRequest } from "./types";

export class ProviderHttpError extends Error {
  status?: number;
  constructor(message: string, status?: number) {
    super(message);
    this.status = status;
  }
}

const TIMEOUT_MS = 240_000;

function config(model: ModelOption) {
  const cloud = cloudProvider(model.provider);
  const baseUrl = (model.baseUrl ?? cloud?.defaultBaseUrl ?? "").replace(/\/+$/, "");
  const apiKey = cloud ? process.env[cloud.keyEnv] : undefined;
  return { baseUrl, apiKey, cloud, label: PROVIDER_LABELS[model.provider] };
}

function headers(apiKey?: string): Record<string, string> {
  return { "Content-Type": "application/json", ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}) };
}

async function errorFromResponse(res: Response, label: string): Promise<ProviderHttpError> {
  const text = await res.text().catch(() => "");
  let reason = "";
  try {
    const data = JSON.parse(text) as { error?: { message?: string } | string };
    reason = typeof data.error === "string" ? data.error : (data.error?.message ?? "");
  } catch {
    reason = text.slice(0, 200);
  }
  // Never echo anything key-like back to the browser.
  reason = reason.replace(/\b(sk-[A-Za-z0-9_-]{6,})\S*/g, "[key]").replace(/\s+/g, " ").trim().slice(0, 240);
  return new ProviderHttpError(reason ? `${label} said: ${reason}` : `${label} returned an error (${res.status}).`, res.status);
}

function chatBody(request: TextRequest, stream: boolean, jsonMode: boolean) {
  const { model, system, messages, effort, maxTokens } = request;
  const cloud = cloudProvider(model.provider);
  return {
    model: model.modelId,
    ...(cloud?.tokenParam === "max_completion_tokens" ? { max_completion_tokens: maxTokens } : { max_tokens: maxTokens }),
    ...(stream ? { stream: true } : {}),
    // Only OpenAI takes an effort hint here; other providers reject unknown knobs.
    ...(model.provider === "openai" ? { reasoning_effort: effort } : {}),
    ...(jsonMode && cloud?.jsonMode ? { response_format: { type: "json_object" } } : {}),
    messages: [{ role: "system", content: system }, ...messages],
  };
}

type ChatCompletion = { choices?: { message?: { content?: string | null } }[] };

function extractJson(text: string): unknown {
  const cleaned = text.replace(/```(?:json)?/gi, "").trim();
  try {
    return JSON.parse(cleaned);
  } catch {
    const start = cleaned.indexOf("{");
    const end = cleaned.lastIndexOf("}");
    if (start >= 0 && end > start) return JSON.parse(cleaned.slice(start, end + 1));
    throw new Error("The AI didn't return JSON.");
  }
}

export const openAICompatibleProvider: Provider = {
  async *streamText(request: TextRequest) {
    const { baseUrl, apiKey, label } = config(request.model);
    if (!baseUrl) throw new ProviderHttpError(`No address is set for ${label}.`);
    let res: Response;
    try {
      res = await fetch(`${baseUrl}/chat/completions`, {
        method: "POST",
        headers: headers(apiKey),
        body: JSON.stringify(chatBody(request, true, false)),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch {
      throw new ProviderHttpError(`Couldn't reach ${label}.`);
    }
    if (!res.ok) throw await errorFromResponse(res, label);

    // A few servers answer a streaming request with one plain JSON response.
    if (!res.headers.get("content-type")?.includes("text/event-stream")) {
      const data = (await res.json().catch(() => ({}))) as ChatCompletion;
      const text = data.choices?.[0]?.message?.content;
      if (text) yield text;
      return;
    }

    const reader = res.body!.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split("\n");
      buffer = lines.pop() ?? "";
      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed.startsWith("data:")) continue;
        const payload = trimmed.slice(5).trim();
        if (payload === "[DONE]") return;
        try {
          const event = JSON.parse(payload) as { choices?: { delta?: { content?: string | null } }[] };
          const delta = event.choices?.[0]?.delta?.content;
          if (delta) yield delta;
        } catch {
          // A partial or keep-alive line; the next chunk completes it.
        }
      }
    }
  },

  async generateJson(request: TextRequest, schema: Record<string, unknown>) {
    const { baseUrl, apiKey, label } = config(request.model);
    if (!baseUrl) throw new ProviderHttpError(`No address is set for ${label}.`);
    const withSchema: TextRequest = {
      ...request,
      system: `${request.system}\n\nReply with a single JSON object that matches this JSON schema, and nothing else:\n${JSON.stringify(schema)}`,
    };
    let res: Response;
    try {
      res = await fetch(`${baseUrl}/chat/completions`, {
        method: "POST",
        headers: headers(apiKey),
        body: JSON.stringify(chatBody(withSchema, false, true)),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch {
      throw new ProviderHttpError(`Couldn't reach ${label}.`);
    }
    if (!res.ok) throw await errorFromResponse(res, label);
    const data = (await res.json().catch(() => ({}))) as ChatCompletion;
    const text = data.choices?.[0]?.message?.content;
    if (!text) throw new Error(`${label} returned no answer.`);
    return extractJson(text);
  },

  describeError(error) {
    if (error instanceof ProviderHttpError) {
      if (error.status === 401 || error.status === 403) return "The API key is missing or wrong. Check the provider's key in the server settings.";
      if (error.status === 404) return "That model isn't available. Pick another one in Settings.";
      if (error.status === 429) return "The provider is busy or out of credit right now. Try again in a moment.";
      if (error.message.startsWith("Couldn't reach")) return `${error.message} If it's a local model, make sure the server is running.`;
      if (error.message) return error.message;
    }
    return "Something went wrong talking to this provider.";
  },
};
