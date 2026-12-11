"use client";

import { ArrowUpRight, BarChart3, FileText, Layers, Loader2, PenLine, Plus, Sparkles, Trash2, Wand2, X } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Drawer } from "@/components/editor/drawer";
import { FolderSelect, useFolders } from "@/components/folder-select";
import { PlatformBadge } from "@/components/social/platform-badge";
import { timeAgo } from "@/lib/docs";
import type { PlatformId, PostFormat } from "@/lib/social/platforms";
import { PROMPT_FORMATS, PROMPT_PACKS, PROMPT_SECTIONS, PROMPTS, type PromptFormat, type TopicPrompt, type UserPack } from "@/lib/social/prompts";
import { CATEGORIES, TEMPLATES, type TemplateCategory } from "@/lib/social/templates";
import { createClient } from "@/lib/supabase/client";

type CustomTemplate = { id: string; name: string; description: string; structure: string; example: string; format: PostFormat };
type DraftRow = {
  id: string;
  platform: PlatformId;
  format: PostFormat;
  content: string;
  parts: string[];
  idea: string;
  status: "draft" | "scheduled" | "publishing" | "published" | "failed";
  folder_id: string | null;
  updated_at: string;
  scheduled_at: string | null;
  published_at: string | null;
};
type Tab = "templates" | "prompts" | "drafts" | "scheduled" | "published";
const TABS: Tab[] = ["templates", "prompts", "drafts", "scheduled", "published"];

export function PostsHome({ initialTab }: { initialTab?: string }) {
  const supabase = useMemo(() => createClient(), []);
  const [tab, setTab] = useState<Tab>(TABS.includes(initialTab as Tab) ? (initialTab as Tab) : "templates");
  const [category, setCategory] = useState<TemplateCategory | "all">("all");
  const [custom, setCustom] = useState<CustomTemplate[]>([]);
  const [drafts, setDrafts] = useState<DraftRow[] | null>(null);
  const [creating, setCreating] = useState(false);
  const [now] = useState(() => Date.now());
  const folders = useFolders();
  const [folderFilter, setFolderFilter] = useState<string | null>(null);

  async function moveToFolder(id: string, folderId: string | null) {
    setDrafts((ds) => ds?.map((d) => (d.id === id ? { ...d, folder_id: folderId } : d)) ?? ds);
    const { error } = await supabase.from("posts").update({ folder_id: folderId }).eq("id", id);
    if (error) alert(`Couldn’t move that post: ${error.message}`);
  }

  const loadCustom = useCallback(async () => {
    const { data } = await supabase.from("post_templates").select("id,name,description,structure,example,format").order("created_at", { ascending: false });
    return (data as CustomTemplate[]) ?? [];
  }, [supabase]);

  useEffect(() => {
    loadCustom().then(setCustom);
    const list = (cols: string) => supabase.from("posts").select(cols).order("updated_at", { ascending: false }).limit(300);
    const base = "id,platform,format,content,parts,idea,status,updated_at,scheduled_at,published_at";
    list(`${base},folder_id`).then(async ({ data, error }) => {
      // Before migration 0014 there's no folder_id column: show the posts without folders.
      const rows = error ? (await list(base)).data : data;
      setDrafts(((rows ?? []) as unknown as DraftRow[]).map((d) => ({ ...d, folder_id: d.folder_id ?? null })));
    });
  }, [supabase, loadCustom]);

  const inFolder = folderFilter ? drafts?.filter((d) => d.folder_id === folderFilter) : drafts;
  const lists = {
    drafts: inFolder?.filter((d) => d.status === "draft"),
    scheduled: inFolder
      ?.filter((d) => d.status === "scheduled" || d.status === "publishing" || d.status === "failed")
      .sort((a, b) => (a.scheduled_at ?? "").localeCompare(b.scheduled_at ?? "")),
    published: inFolder?.filter((d) => d.status === "published").sort((a, b) => (b.published_at ?? "").localeCompare(a.published_at ?? "")),
  };
  const builtIns = category === "all" ? TEMPLATES : TEMPLATES.filter((t) => t.category === category);
  const showCustom = category === "all" || category === "mine";

  async function deleteCustom(id: string) {
    if (!confirm("Delete this template?")) return;
    await supabase.from("post_templates").delete().eq("id", id);
    setCustom((c) => c.filter((t) => t.id !== id));
  }

  return (
    <div className="animate-rise pb-8">
      <header className="flex items-start justify-between gap-3">
        <div>
          <h1 className="font-display text-4xl tracking-tight sm:text-5xl">Posts</h1>
          <p className="mt-1 text-muted">One idea in. Scroll-stopping posts out.</p>
        </div>
        <Link href="/analytics" className="mt-2 flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-2 text-sm ring-1 ring-line transition hover:bg-surface-strong">
          <BarChart3 size={15} /> Analytics
        </Link>
      </header>

      <div className="mt-6 grid gap-3 sm:grid-cols-2">
        <Link href="/posts/new?template=free" className="glass group flex items-center gap-4 rounded-3xl p-5 transition hover:-translate-y-0.5">
          <span className="bg-gradient-brand grid size-12 place-items-center rounded-2xl text-white"><PenLine size={20} /></span>
          <span className="flex-1">
            <span className="block font-display text-xl">Write a post</span>
            <span className="text-sm text-muted">Start from your idea, no template needed.</span>
          </span>
          <ArrowUpRight size={18} className="text-muted transition group-hover:text-ink" />
        </Link>
        <Link href="/posts/repurpose" className="glass group flex items-center gap-4 rounded-3xl p-5 transition hover:-translate-y-0.5">
          <span className="grid size-12 place-items-center rounded-2xl bg-ink text-bg"><Layers size={20} /></span>
          <span className="flex-1">
            <span className="block font-display text-xl">Repurpose a document</span>
            <span className="text-sm text-muted">Turn one piece into posts for every platform.</span>
          </span>
          <ArrowUpRight size={18} className="text-muted transition group-hover:text-ink" />
        </Link>
      </div>

      <div className="mt-8 flex items-center gap-1 overflow-x-auto border-b border-line">
        {(["templates", "prompts", "drafts", "scheduled", "published"] as const).map((t) => {
          const n = t === "templates" || t === "prompts" ? 0 : (lists[t]?.length ?? 0);
          return (
            <button
              key={t}
              onClick={() => setTab(t)}
              className={`-mb-px shrink-0 border-b-2 px-3 py-2.5 text-sm capitalize transition sm:px-4 ${tab === t ? "border-accent font-medium text-ink" : "border-transparent text-muted hover:text-ink"}`}
            >
              {t}
              {n ? ` (${n})` : ""}
            </button>
          );
        })}
      </div>

      {tab === "prompts" && <PromptLibrary />}

      {tab === "templates" && (
        <>
          <div className="-mx-5 mt-4 flex gap-2 overflow-x-auto px-5 pb-1 md:mx-0 md:flex-wrap md:px-0">
            {CATEGORIES.map((c) => (
              <button
                key={c.id}
                onClick={() => setCategory(c.id)}
                className={`shrink-0 rounded-full px-3.5 py-1.5 text-sm transition ${category === c.id ? "bg-ink text-bg" : "glass text-muted hover:text-ink"}`}
              >
                {c.label}
              </button>
            ))}
            <button onClick={() => setCreating(true)} className="flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-1.5 text-sm text-accent hover:bg-accent/10">
              <Plus size={15} /> New template
            </button>
          </div>

          <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {showCustom &&
              custom.map((t) => (
                <div key={t.id} className="relative">
                  <TemplateCard href={`/posts/new?custom=${t.id}`} name={t.name} description={t.description} example={t.example} format={t.format} mine />
                  <button
                    onClick={() => deleteCustom(t.id)}
                    aria-label={`Delete ${t.name}`}
                    className="absolute top-4 right-4 rounded-full p-1.5 text-muted hover:bg-surface-strong hover:text-red-700 dark:hover:text-red-400"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              ))}
            {category === "mine" && custom.length === 0 && (
              <button onClick={() => setCreating(true)} className="col-span-full rounded-3xl p-8 text-center text-muted ring-1 ring-line ring-dashed hover:text-ink">
                <Wand2 className="mx-auto mb-2" /> Save a format you love as your own template.
              </button>
            )}
            {category !== "mine" &&
              builtIns.map((t) => (
                <TemplateCard key={t.key} href={`/posts/new?template=${t.key}`} name={t.name} description={t.description} example={t.example} format={t.format} />
              ))}
          </div>
        </>
      )}

      {tab !== "templates" && tab !== "prompts" && folders.length > 0 && (
        <div className="mt-4 flex justify-end">
          <FolderSelect folders={folders} value={folderFilter} onChange={setFolderFilter} emptyLabel="All folders" label="Show folder" />
        </div>
      )}
      {tab !== "templates" && tab !== "prompts" && (
        <ul className="mt-4 space-y-2">
          {drafts === null && <li className="py-8 text-center text-muted"><Loader2 className="mx-auto animate-spin" /></li>}
          {lists[tab]?.length === 0 && (
            <li className="py-12 text-center text-muted">
              <Sparkles className="mx-auto mb-2 text-accent" />
              {tab === "drafts" ? "No drafts yet. Pick a template and write your first post." : tab === "scheduled" ? "Nothing scheduled. Open a draft and pick a time." : "Nothing published yet."}
            </li>
          )}
          {lists[tab]?.map((d) => (
            <li key={d.id} className="relative">
              <Link href={`/posts/${d.id}`} className={`glass flex items-center gap-3 rounded-2xl p-4 transition hover:-translate-y-0.5 ${folders.length ? "sm:pr-52" : ""}`}>
                <PlatformBadge platform={d.platform} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate">{(d.content || d.parts[0] || "Empty").split("\n")[0]}</span>
                  <span className="text-xs text-muted">
                    {d.format !== "single" ? `${d.format === "thread" ? "Thread" : "Carousel"} · ` : ""}
                    {d.status === "scheduled" && d.scheduled_at
                      ? `${d.platform === "x" ? "Reminder" : "Scheduled"} ${new Date(d.scheduled_at).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}`
                      : d.status === "published" && d.published_at
                        ? `Published ${timeAgo(d.published_at)}`
                        : timeAgo(d.updated_at)}
                  </span>
                </span>
                {d.status === "failed" && <span className="rounded-full bg-rose-500/10 px-2 py-0.5 text-xs text-red-700">Failed</span>}
                {d.status === "scheduled" && d.platform === "x" && d.scheduled_at && new Date(d.scheduled_at).getTime() <= now && (
                  <span className="rounded-full bg-neutral-500/15 px-2 py-0.5 text-xs text-neutral-700 dark:text-neutral-300">Ready to post</span>
                )}
                <ArrowUpRight size={16} className="text-muted" />
              </Link>
              {folders.length > 0 && (
                <FolderSelect
                  folders={folders}
                  value={d.folder_id}
                  onChange={(f) => moveToFolder(d.id, f)}
                  label="Move to folder"
                  className="mt-1.5 w-fit bg-bg sm:absolute sm:top-1/2 sm:right-12 sm:mt-0 sm:-translate-y-1/2"
                />
              )}
            </li>
          ))}
        </ul>
      )}

      {creating && (
        <TemplateForm
          supabase={supabase}
          onClose={() => setCreating(false)}
          onSaved={async () => {
            setCreating(false);
            setCategory("mine");
            setCustom(await loadCustom());
          }}
        />
      )}
    </div>
  );
}

function TemplateCard({
  href,
  name,
  description,
  example,
  format,
  mine,
}: {
  href: string;
  name: string;
  description: string;
  example: string;
  format: PostFormat;
  mine?: boolean;
}) {
  return (
    <Link href={href} className="glass group flex h-full flex-col rounded-3xl p-5 transition hover:-translate-y-0.5 hover:shadow-[0_18px_40px_-20px_rgba(40,30,90,0.18)]">
      <div className="flex items-center gap-2 pr-8">
        <h3 className="font-display text-lg leading-snug tracking-tight">{name}</h3>
        {format !== "single" && <span className="rounded-full bg-surface-strong px-2 py-0.5 text-[11px] text-muted">{format}</span>}
        {mine && <span className="rounded-full bg-accent/10 px-2 py-0.5 text-[11px] text-accent">mine</span>}
      </div>
      <p className="mt-1 text-sm text-muted">{description}</p>
      {example && (
        <div className="mt-3 rounded-2xl bg-surface-strong px-3 py-2">
          <p className="line-clamp-3 text-sm leading-relaxed whitespace-pre-line text-ink/80">
            {example.split("\n").filter((l) => l.trim()).slice(0, 2).join("\n")}
          </p>
        </div>
      )}
      <span className="mt-auto flex items-center gap-1 pt-3 text-sm text-accent opacity-0 transition group-hover:opacity-100">
        Use template <ArrowUpRight size={14} />
      </span>
    </Link>
  );
}

function TemplateForm({ supabase, onClose, onSaved }: { supabase: ReturnType<typeof createClient>; onClose: () => void; onSaved: () => void }) {
  const [form, setForm] = useState({ name: "", description: "", structure: "", example: "", format: "single" as PostFormat });
  const [sample, setSample] = useState("");
  const [learning, setLearning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = (k: keyof typeof form, v: string) => setForm((f) => ({ ...f, [k]: v }));

  async function learn() {
    setLearning(true);
    setError(null);
    try {
      const res = await fetch("/api/ai/posts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode: "extract_template", example: sample }),
      });
      const body = (await res.json()) as { template?: Omit<typeof form, "example">; error?: string };
      if (!body.template) throw new Error(body.error);
      setForm((f) => ({ ...f, ...body.template, example: sample.slice(0, 280) }));
    } catch (e) {
      setError((e as Error).message || "Couldn't analyze that post.");
    }
    setLearning(false);
  }

  async function save() {
    const { error } = await supabase.from("post_templates").insert({ ...form, category: "mine" });
    if (error) setError("Couldn't save the template.");
    else onSaved();
  }

  const field = "mt-1 w-full rounded-xl bg-bg px-3 py-2 ring-1 ring-line outline-none focus:ring-2 focus:ring-accent";
  return (
    <Drawer title="New template" onClose={onClose}>
      <div className="space-y-4 p-5">
        <div className="rounded-2xl bg-surface-strong p-3">
          <p className="flex items-center gap-1.5 text-sm font-medium"><FileText size={15} /> Learn from a post you love</p>
          <textarea value={sample} onChange={(e) => setSample(e.target.value)} rows={4} placeholder="Paste any post whose format you like…" className={field} />
          <button onClick={learn} disabled={learning || !sample.trim()} className="bg-gradient-brand mt-2 flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-sm font-medium text-white disabled:opacity-50">
            {learning ? <Loader2 size={14} className="animate-spin" /> : <Wand2 size={14} />} Fill in the template for me
          </button>
        </div>
        <label className="block text-sm font-medium">Name<input value={form.name} onChange={(e) => set("name", e.target.value)} className={field} placeholder="e.g. Lesson from a client" /></label>
        <label className="block text-sm font-medium">When to use it<input value={form.description} onChange={(e) => set("description", e.target.value)} className={field} /></label>
        <label className="block text-sm font-medium">
          Structure <span className="font-normal text-muted">(the steps the AI follows)</span>
          <textarea value={form.structure} onChange={(e) => set("structure", e.target.value)} rows={5} className={field} placeholder="Line 1: … Then … End with …" />
        </label>
        <label className="block text-sm font-medium">Example (optional)<textarea value={form.example} onChange={(e) => set("example", e.target.value)} rows={3} className={field} /></label>
        <label className="block text-sm font-medium">
          Format
          <select value={form.format} onChange={(e) => set("format", e.target.value)} className={field}>
            <option value="single">Single post</option>
            <option value="thread">Thread</option>
            <option value="carousel">Carousel</option>
          </select>
        </label>
        {error && <p className="text-sm text-red-700 dark:text-red-400">{error}</p>}
        <button onClick={save} disabled={!form.name.trim() || !form.structure.trim()} className="bg-gradient-brand w-full rounded-full px-4 py-2.5 font-medium text-white disabled:opacity-50">
          Save template
        </button>
      </div>
    </Drawer>
  );
}

/** Typeshare-style idea starters: pick a prompt, answer it in your own words, get a post. */
function PromptLibrary() {
  const supabase = useMemo(() => createClient(), []);
  const [theme, setTheme] = useState<string>("all");
  const [format, setFormat] = useState<PromptFormat | "all">("all");
  const [query, setQuery] = useState("");
  const [myPacks, setMyPacks] = useState<UserPack[]>([]);

  const loadPacks = useCallback(async () => {
    const { data } = await supabase.from("prompt_packs").select("id,name,emoji,description,prompts,created_at").order("created_at", { ascending: false });
    return (data as UserPack[]) ?? [];
  }, [supabase]);
  useEffect(() => {
    loadPacks().then(setMyPacks);
  }, [loadPacks]);

  // Your packs' prompts use keys like "my:<packId>:<index>".
  const mine: TopicPrompt[] = myPacks.flatMap((pk) =>
    pk.prompts.map((p, i) => ({ ...p, key: `my:${pk.id}:${i}`, theme: `my:${pk.id}` })),
  );
  const all = [...mine, ...PROMPTS];
  const q = query.trim().toLowerCase();
  const shown = all.filter(
    (p) =>
      (theme === "all" || !!q || p.theme === theme) &&
      (format === "all" || p.format === format) &&
      (!q || p.title.toLowerCase().includes(q) || p.prompt.toLowerCase().includes(q)),
  );
  const packName = (t: string) => (t.startsWith("my:") ? (myPacks.find((p) => `my:${p.id}` === t)?.name ?? "Your pack") : t);
  const packEmoji = (t: string) => (t.startsWith("my:") ? myPacks.find((p) => `my:${p.id}` === t)?.emoji : PROMPT_PACKS[t]?.emoji);

  async function deletePack(id: string) {
    if (!confirm("Delete this pack?")) return;
    await supabase.from("prompt_packs").delete().eq("id", id);
    setMyPacks((p) => p.filter((x) => x.id !== id));
    setTheme("all");
  }

  const packCard = (key: string, name: string, emoji: string | undefined, description: string, count: number, own?: string) => (
    <div key={key} className="relative">
      <button onClick={() => setTheme(key)} className="glass flex h-full w-full flex-col rounded-2xl p-4 text-left transition hover:-translate-y-0.5">
        <span className="text-2xl grayscale" aria-hidden>{emoji}</span>
        <span className="mt-2 pr-6 font-medium">{name} pack</span>
        <span className="mt-1 text-sm text-muted">{description}</span>
        <span className="mt-auto pt-3 text-xs text-muted">{count} prompts{own ? " · yours" : ""}</span>
      </button>
      {own && (
        <button onClick={() => deletePack(own)} aria-label={`Delete ${name} pack`} className="absolute top-3 right-3 rounded-full p-1.5 text-muted hover:bg-surface-strong hover:text-red-700 dark:hover:text-red-400">
          <Trash2 size={14} />
        </button>
      )}
    </div>
  );

  return (
    <div className="mt-4 space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={`Search ${all.length} prompts`}
          aria-label="Search prompts"
          className="min-w-48 flex-1 rounded-full bg-surface px-4 py-2 text-sm ring-1 ring-line outline-none focus:ring-2 focus:ring-accent"
        />
        <select value={format} onChange={(e) => setFormat(e.target.value as PromptFormat | "all")} aria-label="Format" className="rounded-full bg-surface px-3 py-2 text-sm ring-1 ring-line">
          <option value="all">All formats</option>
          {(Object.keys(PROMPT_FORMATS) as PromptFormat[]).map((f) => (
            <option key={f} value={f}>{PROMPT_FORMATS[f].label}</option>
          ))}
        </select>
      </div>

      {theme === "all" && !q ? (
        <>
          <PackMaker onSaved={async () => setMyPacks(await loadPacks())} />
          {myPacks.length > 0 && (
            <>
              <p className="pt-2 text-xs font-semibold tracking-[0.14em] text-muted uppercase">Your packs</p>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                {myPacks.map((pk) =>
                  packCard(`my:${pk.id}`, pk.name, pk.emoji, pk.description, pk.prompts.filter((p) => format === "all" || p.format === format).length, pk.id),
                )}
              </div>
            </>
          )}
          {PROMPT_SECTIONS.map((sec) => (
            <div key={sec.name} className="pt-3">
              <p className="text-xs font-semibold tracking-[0.14em] text-muted uppercase">{sec.name}</p>
              <p className="mb-2 text-sm text-muted">{sec.description}</p>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                {sec.packs.map((t) =>
                  packCard(t, t, PROMPT_PACKS[t]?.emoji, PROMPT_PACKS[t]?.description ?? "", PROMPTS.filter((p) => p.theme === t && (format === "all" || p.format === format)).length),
                )}
              </div>
            </div>
          ))}
        </>
      ) : theme !== "all" ? (
        <div className="flex items-center gap-3 pt-1">
          <button onClick={() => setTheme("all")} className="text-sm text-muted hover:text-ink">← All packs</button>
          <span className="text-sm font-medium">
            <span className="grayscale" aria-hidden>{packEmoji(theme)}</span> {packName(theme)} pack
          </span>
        </div>
      ) : null}

      {(theme !== "all" || q) && shown.length === 0 && <p className="py-10 text-center text-muted">No prompts match that.</p>}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {(theme !== "all" || q ? shown : []).map((p) => (
          <PromptCard key={p.key} p={p} href={`/posts/new?prompt=${encodeURIComponent(p.key)}`} pack={packName(p.theme)} />
        ))}
      </div>
    </div>
  );
}

function PromptCard({ p, href, pack, onRemove }: { p: Pick<TopicPrompt, "emoji" | "title" | "prompt" | "format">; href?: string; pack?: string; onRemove?: () => void }) {
  const body = (
    <>
      <div className="flex items-center justify-between gap-2">
        <span className="text-xl grayscale" aria-hidden>{p.emoji}</span>
        <span className="flex items-center gap-1">
          <span className="rounded-full bg-surface-strong px-2.5 py-0.5 text-xs text-muted">{PROMPT_FORMATS[p.format]?.label ?? p.format}</span>
          {onRemove && (
            <button onClick={onRemove} aria-label={`Remove ${p.title}`} className="rounded-full p-1 text-muted hover:text-red-700 dark:hover:text-red-400">
              <X size={14} />
            </button>
          )}
        </span>
      </div>
      <p className="mt-2 font-medium leading-snug">{p.title}</p>
      <p className="mt-1 line-clamp-3 text-sm text-muted">{p.prompt}</p>
      {pack && <p className="mt-auto pt-3 text-xs text-muted">{pack}</p>}
    </>
  );
  return href ? (
    <Link href={href} className="glass group flex flex-col rounded-2xl p-4 transition hover:-translate-y-0.5">{body}</Link>
  ) : (
    <div className="glass flex flex-col rounded-2xl p-4">{body}</div>
  );
}

type Draft = { name: string; emoji: string; description: string; prompts: { emoji: string; title: string; prompt: string; format: PromptFormat }[] };

/** "Create a pack with AI": type a theme, get a pack of prompts, keep the ones you like. */
function PackMaker({ onSaved }: { onSaved: () => Promise<void> }) {
  const supabase = useMemo(() => createClient(), []);
  const [theme, setTheme] = useState("");
  const [audience, setAudience] = useState(() => {
    try {
      return localStorage.getItem("write.packAudience") ?? "";
    } catch {
      return "";
    }
  });
  const [count, setCount] = useState(8);
  const [busy, setBusy] = useState<null | "make" | "save">(null);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);

  async function make() {
    if (!theme.trim()) return;
    setBusy("make");
    setError(null);
    try {
      localStorage.setItem("write.packAudience", audience);
    } catch {}
    try {
      const res = await fetch("/api/ai/prompt-pack", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ theme, audience, count }) });
      const body = (await res.json()) as { pack?: Draft; error?: string };
      if (!body.pack) throw new Error(body.error || "Couldn't create the pack.");
      setDraft(body.pack);
    } catch (e) {
      setError((e as Error).message);
    }
    setBusy(null);
  }

  async function save() {
    if (!draft?.prompts.length) return;
    setBusy("save");
    const { error } = await supabase.from("prompt_packs").insert(draft);
    setBusy(null);
    if (error) {
      const missing = /prompt_packs|does not exist|schema cache/i.test(error.message);
      return setError(
        missing
          ? "Couldn't save the pack: the packs table isn't in your database yet. Run supabase/migrations/0009_prompt_packs.sql in Supabase's SQL Editor, then try again."
          : `Couldn't save the pack: ${error.message}`,
      );
    }
    setDraft(null);
    setTheme("");
    await onSaved();
  }

  return (
    <section className="glass rounded-3xl p-4 sm:p-5">
      <div className="flex items-center gap-2">
        <Wand2 size={17} />
        <h3 className="font-medium">Create a pack with AI</h3>
      </div>
      <p className="mt-0.5 text-sm text-muted">Type any theme and get fresh prompts written for you. Keep the ones you like.</p>
      <div className="mt-3 grid gap-2 sm:grid-cols-[1fr_1fr_auto_auto]">
        <input
          value={theme}
          onChange={(e) => setTheme(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && make()}
          placeholder="Theme, e.g. lessons from the restoration business"
          aria-label="Pack theme"
          className="rounded-xl bg-bg px-3 py-2 text-sm ring-1 ring-line outline-none focus:ring-2 focus:ring-accent"
        />
        <input
          value={audience}
          onChange={(e) => setAudience(e.target.value)}
          placeholder="About you (optional): business coach for owners…"
          aria-label="About you or your audience"
          className="rounded-xl bg-bg px-3 py-2 text-sm ring-1 ring-line outline-none focus:ring-2 focus:ring-accent"
        />
        <select value={count} onChange={(e) => setCount(Number(e.target.value))} aria-label="Number of prompts" className="rounded-xl bg-bg px-2 py-2 text-sm ring-1 ring-line">
          {[6, 8, 10, 12].map((n) => (
            <option key={n} value={n}>{n} prompts</option>
          ))}
        </select>
        <button onClick={make} disabled={!theme.trim() || !!busy} className="bg-gradient-brand flex items-center justify-center gap-1.5 rounded-xl px-4 py-2 text-sm font-medium text-white disabled:opacity-50">
          {busy === "make" ? <Loader2 size={15} className="animate-spin" /> : <Sparkles size={15} />} {draft ? "Make another" : "Create pack"}
        </button>
      </div>
      {error && <p className="mt-2 text-sm text-red-700 dark:text-red-400">{error}</p>}

      {draft && (
        <div className="mt-4 space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xl grayscale" aria-hidden>{draft.emoji}</span>
            <input
              value={draft.name}
              onChange={(e) => setDraft({ ...draft, name: e.target.value })}
              aria-label="Pack name"
              className="rounded-lg bg-transparent px-1 font-medium outline-none ring-line focus:ring-1"
            />
            <span className="text-sm text-muted">{draft.description}</span>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {draft.prompts.map((p, i) => (
              <PromptCard key={i} p={p} onRemove={() => setDraft({ ...draft, prompts: draft.prompts.filter((_, j) => j !== i) })} />
            ))}
          </div>
          <div className="flex gap-2">
            <button onClick={save} disabled={!draft.prompts.length || !!busy} className="bg-gradient-brand flex items-center gap-1.5 rounded-full px-4 py-2 text-sm font-medium text-white disabled:opacity-50">
              {busy === "save" ? <Loader2 size={15} className="animate-spin" /> : <Plus size={15} />} Save pack ({draft.prompts.length})
            </button>
            <button onClick={() => setDraft(null)} className="rounded-full px-3 py-2 text-sm text-muted hover:text-ink">Discard</button>
          </div>
        </div>
      )}
    </section>
  );
}
