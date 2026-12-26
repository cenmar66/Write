"use client";

import { Check, ChevronUp, Cpu, Feather, Laptop, Pencil, Plus, Trash2 } from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import type { ModelCatalog, ProviderStatus } from "@/lib/ai/catalog";
import {
  DEFAULT_MODEL,
  findModel,
  MODELS,
  PROVIDER_LABELS,
  slugifyEndpointId,
  type LocalEndpoint,
  type ModelOption,
  type ProviderId,
} from "@/lib/ai/models";
import { createClient } from "@/lib/supabase/client";
import { useStyles } from "./style-select";
import { Switch } from "./switch";

type CatalogData = ModelCatalog & { endpoints: LocalEndpoint[] };

const PROVIDER_ORDER: ProviderId[] = ["anthropic", "openai", "deepseek", "sakana", "moonshot", "local"];

/** Reads and saves the chosen AI model (stored in Supabase, so it syncs across devices). */
function useAiModel() {
  const supabase = useMemo(() => createClient(), []);
  const [modelId, setModelId] = useState<string | null>(null);
  const [voice, setVoice] = useState<{ enabled: boolean }>({ enabled: true });
  const [catalog, setCatalog] = useState<CatalogData | null>(null);
  const [endpoints, setEndpoints] = useState<LocalEndpoint[]>([]);

  useEffect(() => {
    supabase
      .from("user_settings")
      .select("ai_model,voice_enabled")
      .maybeSingle()
      .then(({ data }) => {
        setModelId(findModel(data?.ai_model ?? DEFAULT_MODEL).id);
        setVoice({ enabled: data?.voice_enabled ?? true });
      });
  }, [supabase]);

  useEffect(() => {
    fetch("/api/ai/models")
      .then((r) => (r.ok ? (r.json() as Promise<CatalogData>) : null))
      .then((data) => {
        if (!data) return;
        setCatalog(data);
        setEndpoints(data.endpoints ?? []);
      })
      .catch(() => {});
  }, []);

  async function save(patch: Record<string, unknown>) {
    const { data: session } = await supabase.auth.getSession();
    const { error } = await supabase
      .from("user_settings")
      .upsert({ user_id: session.session?.user.id, ...patch, updated_at: new Date().toISOString() });
    return !error;
  }

  async function choose(id: string) {
    const previous = modelId;
    setModelId(id);
    if (!(await save({ ai_model: id }))) setModelId(previous);
  }

  async function setVoiceEnabled(enabled: boolean) {
    setVoice({ enabled });
    if (!(await save({ voice_enabled: enabled }))) setVoice({ enabled: !enabled });
  }

  /** Saves the local endpoint list, then re-asks the server what each endpoint serves. */
  async function saveEndpoints(next: LocalEndpoint[]) {
    const previous = endpoints;
    setEndpoints(next);
    if (!(await save({ ai_local_endpoints: next }))) {
      setEndpoints(previous);
      return;
    }
    fetch("/api/ai/models")
      .then((r) => (r.ok ? (r.json() as Promise<CatalogData>) : null))
      .then((data) => {
        if (data) setCatalog(data);
      })
      .catch(() => {});
  }

  return { model: modelId ? findModel(modelId) : null, modelId, choose, voice, setVoiceEnabled, catalog, endpoints, saveEndpoints };
}

function ModelRow({ m, active, onChoose }: { m: ModelOption; active: boolean; onChoose: (id: string) => void }) {
  return (
    <button
      role="radio"
      aria-checked={active}
      onClick={() => onChoose(m.id)}
      className={`flex w-full items-center gap-4 rounded-2xl p-4 text-left ring-1 transition ${
        active ? "bg-surface-strong ring-accent" : "ring-line hover:bg-surface-strong/60"
      }`}
    >
      <span
        className={`grid size-10 shrink-0 place-items-center rounded-xl ${
          active ? "bg-gradient-brand text-white" : "bg-surface-strong text-muted"
        }`}
      >
        {m.provider === "local" ? <Laptop size={18} /> : <Cpu size={18} />}
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-center gap-x-2 font-medium">
          <span className="break-all">{m.label}</span>
          {m.id === DEFAULT_MODEL && <span className="rounded-full bg-surface-strong px-2 py-0.5 text-[11px] text-muted">default</span>}
        </span>
        <span className="block text-sm text-muted">{m.blurb}</span>
      </span>
      <span className="hidden shrink-0 text-xs text-muted sm:block">{m.cost}</span>
      <span className={`grid size-5 shrink-0 place-items-center rounded-full ${active ? "bg-accent text-white" : "ring-1 ring-line"}`}>
        {active && <Check size={13} />}
      </span>
    </button>
  );
}

function EndpointBlock({
  endpoint,
  models,
  status,
  activeId,
  onChoose,
  onSave,
  onRemove,
}: {
  endpoint: LocalEndpoint;
  models: ModelOption[];
  status: "ok" | "unreachable" | undefined;
  activeId: string | null;
  onChoose: (id: string) => void;
  onSave: (endpoint: LocalEndpoint) => void;
  onRemove: (id: string) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(endpoint.name);
  const [url, setUrl] = useState(endpoint.baseUrl);
  const valid = name.trim().length > 0 && /^https?:\/\/\S+$/.test(url.trim());

  return (
    <div className="rounded-2xl ring-1 ring-line">
      <div className="flex items-center gap-3 px-4 pt-3 pb-1">
        <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-surface-strong text-muted">
          <Laptop size={15} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate font-medium">{endpoint.name}</span>
          <span className="block truncate text-xs text-muted">
            {endpoint.baseUrl} · {status === "ok" ? `${models.length} model${models.length === 1 ? "" : "s"}` : "not reachable right now"}
          </span>
        </span>
        <button
          onClick={() => {
            setName(endpoint.name);
            setUrl(endpoint.baseUrl);
            setEditing(!editing);
          }}
          aria-label={`Edit ${endpoint.name}`}
          className="grid size-8 place-items-center rounded-lg text-muted transition hover:bg-surface-strong hover:text-ink"
        >
          <Pencil size={14} />
        </button>
        <button
          onClick={() => onRemove(endpoint.id)}
          aria-label={`Remove ${endpoint.name}`}
          className="grid size-8 place-items-center rounded-lg text-muted transition hover:bg-surface-strong hover:text-ink"
        >
          <Trash2 size={14} />
        </button>
      </div>
      {editing && (
        <div className="space-y-2 px-4 pt-2 pb-3">
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Name, e.g. Spark Ollama"
            className="w-full rounded-xl bg-surface-strong px-3 py-2 text-sm outline-none ring-line focus:ring-2"
          />
          <input
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="http://192.168.1.159:11434/v1"
            className="w-full rounded-xl bg-surface-strong px-3 py-2 text-sm outline-none ring-line focus:ring-2"
          />
          <div className="flex gap-2">
            <button
              disabled={!valid}
              onClick={() => {
                onSave({ id: endpoint.id, name: name.trim(), baseUrl: url.trim().replace(/\/+$/, "") });
                setEditing(false);
              }}
              className="rounded-full bg-accent px-4 py-1.5 text-sm text-white transition disabled:opacity-40"
            >
              Save
            </button>
            <button onClick={() => setEditing(false)} className="rounded-full px-4 py-1.5 text-sm text-muted transition hover:text-ink">
              Cancel
            </button>
          </div>
        </div>
      )}
      <div className="space-y-2 px-3 pb-3">
        {models.map((m) => (
          <ModelRow key={m.id} m={m} active={activeId === m.id} onChoose={onChoose} />
        ))}
        {status !== "ok" && models.length === 0 && (
          <p className="px-1 pb-1 text-sm text-muted">Start this server, then reopen Settings — the models it serves appear here on their own.</p>
        )}
      </div>
    </div>
  );
}

/** Full list for the Settings page. */
export function ModelList() {
  const { modelId, choose, catalog, endpoints, saveEndpoints } = useAiModel();
  const [newName, setNewName] = useState("");
  const [newUrl, setNewUrl] = useState("");
  const models = catalog?.models ?? MODELS;
  const providers: ProviderStatus[] =
    catalog?.providers ?? PROVIDER_ORDER.map((id) => ({ id, label: PROVIDER_LABELS[id], keyEnv: null, configured: id === "anthropic" }));
  const cloudSections = PROVIDER_ORDER.filter((p) => p !== "anthropic" && p !== "local").map((p) => ({
    provider: p,
    status: providers.find((s) => s.id === p),
    models: models.filter((m) => m.provider === p),
  }));
  const canAdd = newName.trim().length > 0 && /^https?:\/\/\S+$/.test(newUrl.trim());

  function addEndpoint() {
    const base = slugifyEndpointId(newName);
    let id = base;
    while (endpoints.some((e) => e.id === id)) id = `${id}-2`;
    saveEndpoints([...endpoints, { id, name: newName.trim(), baseUrl: newUrl.trim().replace(/\/+$/, "") }]);
    setNewName("");
    setNewUrl("");
  }

  return (
    <div className="space-y-6" role="radiogroup" aria-label="AI model">
      <div className="space-y-2">
        <p className="text-sm font-medium text-muted">Claude</p>
        {models
          .filter((m) => m.provider === "anthropic")
          .map((m) => (
            <ModelRow key={m.id} m={m} active={modelId === m.id} onChoose={choose} />
          ))}
      </div>

      {cloudSections.map(({ provider, status, models: providerModels }) => (
        <div key={provider} className="space-y-2">
          <p className="text-sm font-medium text-muted">{PROVIDER_LABELS[provider]}</p>
          {status?.configured ? (
            providerModels.map((m) => <ModelRow key={m.id} m={m} active={modelId === m.id} onChoose={choose} />)
          ) : (
            <div className="flex items-center gap-4 rounded-2xl p-4 opacity-60 ring-1 ring-line ring-dashed">
              <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-surface-strong text-muted">
                <Cpu size={18} />
              </span>
              <span className="flex-1">
                <span className="font-medium">Not connected</span>
                <span className="block text-sm text-muted">
                  Add {status?.keyEnv ?? "the API key"} to the server and {PROVIDER_LABELS[provider]} models appear here, fetched live.
                </span>
              </span>
            </div>
          )}
        </div>
      ))}

      <div className="space-y-2">
        <p className="text-sm font-medium text-muted">Local AI — your own servers</p>
        {endpoints.map((endpoint) => (
          <EndpointBlock
            key={endpoint.id}
            endpoint={endpoint}
            models={models.filter((m) => m.provider === "local" && m.endpointId === endpoint.id)}
            status={catalog?.endpointStatus[endpoint.id]}
            activeId={modelId}
            onChoose={choose}
            onSave={(updated) => saveEndpoints(endpoints.map((e) => (e.id === updated.id ? updated : e)))}
            onRemove={(id) => saveEndpoints(endpoints.filter((e) => e.id !== id))}
          />
        ))}
        <div className="space-y-2 rounded-2xl p-4 ring-1 ring-line ring-dashed">
          <p className="font-medium">Add a local endpoint</p>
          <p className="text-sm text-muted">Any OpenAI-compatible server: Ollama, llama-server, LM Studio. Its models are discovered automatically.</p>
          <input
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="Name, e.g. Studio Ollama"
            className="w-full rounded-xl bg-surface-strong px-3 py-2 text-sm outline-none ring-line focus:ring-2"
          />
          <input
            value={newUrl}
            onChange={(e) => setNewUrl(e.target.value)}
            placeholder="http://localhost:11434/v1"
            className="w-full rounded-xl bg-surface-strong px-3 py-2 text-sm outline-none ring-line focus:ring-2"
          />
          <button
            disabled={!canAdd}
            onClick={addEndpoint}
            className="flex items-center gap-1.5 rounded-full bg-accent px-4 py-1.5 text-sm text-white transition disabled:opacity-40"
          >
            <Plus size={14} /> Add endpoint
          </button>
        </div>
      </div>
    </div>
  );
}

/** Small switcher for the editor's bottom dock: AI model, plus this document's writing style. */
export function ModelChip({ documentId, styleId: initialStyle = null }: { documentId?: string; styleId?: string | null }) {
  const { model, choose, voice, setVoiceEnabled, catalog } = useAiModel();
  const styles = useStyles();
  const supabase = useMemo(() => createClient(), []);
  const [styleId, setStyleId] = useState<string | null>(initialStyle);
  const [open, setOpen] = useState(false);
  const current = styles?.find((s) => s.id === styleId) ?? styles?.find((s) => s.is_default);
  const styleOn = voice.enabled && !!current?.profile;
  const allModels = catalog?.models ?? MODELS;
  const groups = PROVIDER_ORDER.map((p) => ({
    provider: p,
    models: allModels.filter((m) => m.provider === p),
  })).filter((g) => g.models.length > 0);

  async function pickStyle(id: string | null) {
    if (!documentId) return;
    const previous = styleId;
    setStyleId(id);
    const { error } = await supabase.from("documents").update({ style_id: id }).eq("id", documentId);
    if (error) setStyleId(previous);
  }

  return (
    <div className="relative">
      <button
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => setOpen(!open)}
        aria-label="Choose AI model and style"
        className="flex items-center gap-1 rounded-full px-3 py-2 text-xs text-muted transition hover:bg-surface-strong hover:text-ink"
      >
        <Cpu size={13} />
        {model?.short ?? "…"}
        {styleOn && <Feather size={12} className="text-accent" aria-label={`Style: ${current?.name}`} />}
        <ChevronUp size={13} />
      </button>
      {open && (
        <>
          <div className="fixed inset-0 z-30" onClick={() => setOpen(false)} />
          <div className="absolute bottom-12 left-1/2 z-40 max-h-[70dvh] w-64 -translate-x-1/2 overflow-y-auto rounded-2xl border border-line bg-bg p-1.5 shadow-xl">
            <p className="px-3 pt-1.5 pb-1 text-xs text-muted">AI model</p>
            {groups.map((g) => (
              <div key={g.provider}>
                <p className="px-3 pt-1.5 pb-0.5 text-[11px] tracking-wide text-muted uppercase">{PROVIDER_LABELS[g.provider]}</p>
                {g.models.map((m) => (
                  <button
                    key={m.id}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => {
                      choose(m.id);
                      setOpen(false);
                    }}
                    className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-sm transition hover:bg-surface-strong"
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block truncate">{m.label}</span>
                      <span className="block text-xs text-muted">{m.provider === "local" ? m.endpointName : m.cost}</span>
                    </span>
                    {model?.id === m.id && <Check size={15} className="shrink-0 text-accent" />}
                  </button>
                ))}
              </div>
            ))}
            <div className="my-1 h-px bg-line" />
            <label className="flex items-center gap-2 rounded-xl px-3 py-2 text-sm">
              <Feather size={15} className="text-accent" />
              <span className="flex-1">Use writing style</span>
              <Switch label="Use writing style" checked={voice.enabled} onChange={setVoiceEnabled} />
            </label>
            {voice.enabled && documentId && styles && styles.length > 0 && (
              <>
                <p className="px-3 pt-1 pb-1 text-xs text-muted">Style for this document</p>
                {styles.map((s) => {
                  const selected = s.id === styleId || (!styleId && s.is_default);
                  return (
                    <button
                      key={s.id}
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => pickStyle(s.is_default ? null : s.id)}
                      className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-sm transition hover:bg-surface-strong"
                    >
                      <span className="min-w-0 flex-1 truncate">{s.name}</span>
                      {!s.profile && <span className="text-[11px] text-muted">not built</span>}
                      {selected && <Check size={15} className="text-accent" />}
                    </button>
                  );
                })}
              </>
            )}
            <Link href="/styles" className="flex items-center gap-2 rounded-xl px-3 py-2 text-sm text-muted hover:bg-surface-strong hover:text-ink">
              <Feather size={15} /> {styles?.length ? "Manage styles →" : "Teach it a style →"}
            </Link>
          </div>
        </>
      )}
    </div>
  );
}
