import type { ProviderId } from "../models";
import { anthropicProvider } from "./anthropic";
import { openAICompatibleProvider } from "./openai-compatible";
import type { Provider } from "./types";

// Claude has its own API. Everything else — OpenAI, DeepSeek, Sakana Fugu,
// Moonshot (Kimi) and local servers — speaks the OpenAI chat-completions
// shape, so one adapter serves them all; the ModelOption carries the address.
export const PROVIDERS: Record<ProviderId, Provider> = {
  anthropic: anthropicProvider,
  openai: openAICompatibleProvider,
  deepseek: openAICompatibleProvider,
  sakana: openAICompatibleProvider,
  moonshot: openAICompatibleProvider,
  local: openAICompatibleProvider,
};
