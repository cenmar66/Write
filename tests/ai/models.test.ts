import { describe, expect, it } from "vitest";
import {
  DEFAULT_LOCAL_ENDPOINTS,
  findModel,
  normalizeLocalEndpoints,
  parseSelectionId,
  selectionId,
} from "@/lib/ai/models";

describe("selection ids", () => {
  it("keeps Claude ids bare for backwards compatibility", () => {
    expect(selectionId("anthropic", "claude-opus-5-5")).toBe("claude-opus-5-5");
    expect(parseSelectionId("claude-opus-5-5")).toEqual({ provider: "anthropic", modelId: "claude-opus-5-5" });
  });

  it("round-trips cloud providers", () => {
    expect(selectionId("openai", "gpt-5.4")).toBe("openai::gpt-5.4");
    expect(parseSelectionId("openai::gpt-5.4")).toEqual({ provider: "openai", modelId: "gpt-5.4" });
    expect(parseSelectionId("moonshot::kimi-k3")).toEqual({ provider: "moonshot", modelId: "kimi-k3" });
    expect(parseSelectionId("sakana::fugu-max")).toEqual({ provider: "sakana", modelId: "fugu-max" });
  });

  it("round-trips local models whose ids contain single colons", () => {
    const id = selectionId("local", "qwen3-vl:32b", "spark-ollama");
    expect(id).toBe("local::spark-ollama::qwen3-vl:32b");
    expect(parseSelectionId(id)).toEqual({ provider: "local", modelId: "qwen3-vl:32b", endpointId: "spark-ollama" });
  });

  it("rejects junk", () => {
    expect(parseSelectionId("not-a-model")).toBeNull();
    expect(parseSelectionId("bogus::model")).toBeNull();
    expect(parseSelectionId("local::::x")).toBeNull();
  });

  it("findModel rebuilds a display option for a discovered model", () => {
    const m = findModel("deepseek::deepseek-chat");
    expect(m.provider).toBe("deepseek");
    expect(m.modelId).toBe("deepseek-chat");
    expect(findModel("claude-sonnet-5-5").provider).toBe("anthropic");
    expect(findModel("garbage").id).toBe("claude-opus-5-5");
  });
});

describe("normalizeLocalEndpoints", () => {
  it("uses the presets when never set", () => {
    const out = normalizeLocalEndpoints(null);
    expect(out.map((e) => e.id)).toEqual(["spark-ollama", "spark-llama-server", "mac-local"]);
    expect(out[0].baseUrl).toBe("http://192.168.1.159:11434/v1");
    expect(DEFAULT_LOCAL_ENDPOINTS).toHaveLength(3);
  });

  it("keeps an empty list empty (the user removed them all)", () => {
    expect(normalizeLocalEndpoints([])).toEqual([]);
  });

  it("cleans and dedupes stored endpoints", () => {
    const out = normalizeLocalEndpoints([
      { id: "a", name: "A", baseUrl: "http://x:1/v1/" },
      { id: "a", name: "A again", baseUrl: "http://y:2/v1" },
      { name: "No URL", baseUrl: "not a url" },
      { name: "Fresh Name", baseUrl: "http://z:3/v1" },
      "junk",
    ]);
    expect(out.map((e) => e.id)).toEqual(["a", "a-2", "fresh-name"]);
    expect(out[0].baseUrl).toBe("http://x:1/v1");
  });
});
