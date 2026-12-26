import { afterEach, describe, expect, it, vi } from "vitest";
import { buildModelCatalog, fetchModelIds } from "@/lib/ai/catalog";
import { discoveredModel, type LocalEndpoint } from "@/lib/ai/models";
import { openAICompatibleProvider, ProviderHttpError } from "@/lib/ai/providers/openai-compatible";
import type { TextRequest } from "@/lib/ai/providers/types";

const req = (model: ReturnType<typeof discoveredModel>): TextRequest => ({
  model,
  system: "You are a writing assistant.",
  messages: [{ role: "user", content: "Say hi" }],
  effort: "low",
  maxTokens: 100,
});

function sseResponse(chunks: string[]): Response {
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      const enc = new TextEncoder();
      for (const c of chunks) controller.enqueue(enc.encode(c));
      controller.close();
    },
  });
  return new Response(body, { headers: { "Content-Type": "text/event-stream" } });
}

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json" } });
}

afterEach(() => {
  vi.unstubAllGlobals();
  delete process.env.OPENAI_API_KEY;
  delete process.env.DEEPSEEK_API_KEY;
  delete process.env.SAKANA_API_KEY;
  delete process.env.MOONSHOT_API_KEY;
});

describe("openAICompatibleProvider.streamText", () => {
  it("streams deltas from an OpenAI-compatible server", async () => {
    const fetchMock = vi.fn(async () =>
      sseResponse([
        'data: {"choices":[{"delta":{"content":"Hello"}}]}\n',
        'data: {"choices":[{"delta":{"content":" world"}}]}\n',
        "data: [DONE]\n",
      ]),
    );
    vi.stubGlobal("fetch", fetchMock);
    const model = discoveredModel("local", "qwen3-vl:32b", { id: "spark-ollama", name: "Spark Ollama", baseUrl: "http://spark:11434/v1" }, "http://spark:11434/v1");
    let out = "";
    for await (const chunk of openAICompatibleProvider.streamText(req(model))) out += chunk;
    expect(out).toBe("Hello world");
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("http://spark:11434/v1/chat/completions");
    const body = JSON.parse(init.body as string) as Record<string, unknown>;
    expect(body.model).toBe("qwen3-vl:32b");
    expect(body.stream).toBe(true);
    expect(body.max_tokens).toBe(100);
    expect((init.headers as Record<string, string>).Authorization).toBeUndefined();
  });

  it("sends the key and max_completion_tokens for OpenAI", async () => {
    process.env.OPENAI_API_KEY = "sk-test";
    const fetchMock = vi.fn(async () => sseResponse(["data: [DONE]\n"]));
    vi.stubGlobal("fetch", fetchMock);
    const model = discoveredModel("openai", "gpt-5.4", undefined, "https://api.openai.com/v1");
    let drained = "";
    for await (const chunk of openAICompatibleProvider.streamText(req(model))) drained += chunk;
    expect(drained).toBe("");
    const [, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer sk-test");
    const body = JSON.parse(init.body as string) as Record<string, unknown>;
    expect(body.max_completion_tokens).toBe(100);
    expect(body.max_tokens).toBeUndefined();
  });

  it("turns an HTTP error into a ProviderHttpError with the status", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => jsonResponse({ error: { message: "bad key" } }, 401)));
    const model = discoveredModel("deepseek", "deepseek-chat", undefined, "https://api.deepseek.com");
    await expect(async () => {
      for await (const chunk of openAICompatibleProvider.streamText(req(model))) void chunk;
    }).rejects.toBeInstanceOf(ProviderHttpError);
    expect(openAICompatibleProvider.describeError(new ProviderHttpError("x", 401))).toContain("API key");
    expect(openAICompatibleProvider.describeError(new ProviderHttpError("x", 404))).toContain("isn't available");
  });
});

describe("openAICompatibleProvider.generateJson", () => {
  it("parses fenced JSON and asks for JSON mode where supported", async () => {
    const fetchMock = vi.fn(async () => jsonResponse({ choices: [{ message: { content: '```json\n{"steps":[1,2]}\n```' } }] }));
    vi.stubGlobal("fetch", fetchMock);
    const model = discoveredModel("moonshot", "kimi-k3", undefined, "https://api.moonshot.ai/v1");
    const out = (await openAICompatibleProvider.generateJson(req(model), { type: "object" })) as { steps: number[] };
    expect(out.steps).toEqual([1, 2]);
    const body = JSON.parse((fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1].body as string) as Record<string, unknown>;
    expect(body.response_format).toEqual({ type: "json_object" });
  });

  it("does not send response_format to Sakana (prompt-only JSON)", async () => {
    const fetchMock = vi.fn(async () => jsonResponse({ choices: [{ message: { content: '{"ok":true}' } }] }));
    vi.stubGlobal("fetch", fetchMock);
    const model = discoveredModel("sakana", "fugu-max", undefined, "https://api.sakana.ai/v1");
    await openAICompatibleProvider.generateJson(req(model), { type: "object" });
    const body = JSON.parse((fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1].body as string) as Record<string, unknown>;
    expect(body.response_format).toBeUndefined();
  });
});

describe("model discovery", () => {
  it("fetchModelIds reads the OpenAI-shaped list and fails soft", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => jsonResponse({ data: [{ id: "a" }, { id: "b" }, {}] })));
    expect(await fetchModelIds("http://x/v1", undefined, 1000)).toEqual(["a", "b"]);
    vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("down"); }));
    expect(await fetchModelIds("http://x/v1", undefined, 1000)).toBeNull();
  });

  it("a local endpoint lists whatever it serves, open-weight Kimi included", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => jsonResponse({ data: [{ id: "qwen3-vl:32b" }, { id: "kimi-k2.5" }] })));
    const endpoint: LocalEndpoint = { id: "spark-ollama", name: "Spark Ollama", baseUrl: "http://192.168.1.159:11434/v1" };
    const catalog = await buildModelCatalog([endpoint]);
    const local = catalog.models.filter((m) => m.provider === "local");
    expect(local.map((m) => m.modelId)).toEqual(["qwen3-vl:32b", "kimi-k2.5"]);
    expect(local[0].id).toBe("local::spark-ollama::qwen3-vl:32b");
    expect(catalog.endpointStatus["spark-ollama"]).toBe("ok");
  });

  it("an unreachable endpoint reports honestly and Claude still lists", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("down"); }));
    const endpoint: LocalEndpoint = { id: "mac-local", name: "Mac local", baseUrl: "http://localhost:11434/v1" };
    const catalog = await buildModelCatalog([endpoint]);
    expect(catalog.endpointStatus["mac-local"]).toBe("unreachable");
    expect(catalog.models.some((m) => m.provider === "anthropic")).toBe(true);
    expect(catalog.providers.find((p) => p.id === "openai")?.configured).toBe(false);
  });

  it("cloud lists hide non-writing models and use the fallback when fetch fails", async () => {
    process.env.OPENAI_API_KEY = "sk-test";
    vi.stubGlobal("fetch", vi.fn(async () => jsonResponse({ data: [{ id: "gpt-9" }, { id: "text-embedding-3" }, { id: "whisper-1" }] })));
    const catalog = await buildModelCatalog([]);
    expect(catalog.models.filter((m) => m.provider === "openai").map((m) => m.modelId)).toEqual(["gpt-9"]);
    vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("down"); }));
    const fallback = await buildModelCatalog([]);
    expect(fallback.models.filter((m) => m.provider === "openai").length).toBeGreaterThan(0);
  });
});
