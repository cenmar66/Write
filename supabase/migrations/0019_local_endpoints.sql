-- 0019: WriteSatori multi-provider models -------------------------------------
--
-- The AI model picker is no longer Claude-only. Cloud providers (OpenAI,
-- DeepSeek, Sakana Fugu, Moonshot) are configured with server-side API keys
-- and need no database change. Local AI is different: each person can keep
-- several named local endpoints (an Ollama or llama-server on their own
-- machines), each with its own address and its own live model list.
--
-- This adds one jsonb column holding those endpoints:
--   [{ "id": "spark-ollama", "name": "Spark Ollama", "baseUrl": "http://192.168.1.159:11434/v1" }, ...]
-- NULL means "never set" and the app uses its built-in presets. An empty
-- array is a real choice (all endpoints removed) and is kept as-is.
--
-- Safe to run more than once. Never deletes data.

alter table public.user_settings
  add column if not exists ai_local_endpoints jsonb;
