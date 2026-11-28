import type { SupabaseClient } from "@supabase/supabase-js";
import { getAccount } from "./accounts";

// Finds which of your documents are already published on Substack, so they stop showing as drafts.
// Reads your publication's public archive (the list readers see), so it needs no extra permission.

export type SubstackPost = { id: number; title: string; url: string; postDate: string };
export type DocForMatch = { id: string; title: string; substack_post_id: number | null; published_at: string | null };
export type Match = { docId: string; post: SubstackPost };

/** Titles compared loosely: case, quotes, punctuation and extra spaces don't matter. */
export function normalizeTitle(t: string): string {
  return t
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[’‘`´]/g, "'")
    .replace(/[^\p{L}\p{N}' ]+/gu, " ")
    .replace(/'/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Pairs documents with published posts: by the Substack id saved when the draft was sent,
 * otherwise by matching title. Each post matches at most one document (the most recent one,
 * as docs come newest first). Documents already marked published are left alone.
 */
export function matchPublished(docs: DocForMatch[], posts: SubstackPost[]): Match[] {
  const out: Match[] = [];
  const used = new Set<number>();
  const byId = new Map(posts.map((p) => [p.id, p]));
  for (const d of docs) {
    if (d.published_at || d.substack_post_id === null) continue;
    const p = byId.get(Number(d.substack_post_id));
    if (p && !used.has(p.id)) {
      out.push({ docId: d.id, post: p });
      used.add(p.id);
    }
  }
  const byTitle = new Map<string, SubstackPost>();
  for (const p of posts) {
    const key = normalizeTitle(p.title);
    if (key && !byTitle.has(key)) byTitle.set(key, p);
  }
  for (const d of docs) {
    if (d.published_at || out.some((m) => m.docId === d.id)) continue;
    const key = normalizeTitle(d.title);
    if (!key || key === "untitled") continue;
    const p = byTitle.get(key);
    if (p && !used.has(p.id)) {
      out.push({ docId: d.id, post: p });
      used.add(p.id);
    }
  }
  return out;
}

type ArchivePost = { id: number; title?: string; canonical_url?: string; slug?: string; post_date?: string; type?: string };

/** Your publication's published posts, newest first (up to 500). */
export async function fetchSubstackPosts(subdomain: string): Promise<SubstackPost[]> {
  const posts: SubstackPost[] = [];
  for (let offset = 0; offset < 500; offset += 50) {
    const res = await fetch(`https://${subdomain}.substack.com/api/v1/archive?sort=new&offset=${offset}&limit=50`, {
      headers: { Accept: "application/json" },
      cache: "no-store",
    });
    if (!res.ok) throw new Error(`Substack: couldn't read your published posts (HTTP ${res.status}).`);
    const page = (await res.json()) as ArchivePost[];
    if (!Array.isArray(page) || !page.length) break;
    for (const p of page) {
      if (!p?.id || !p.title || !p.post_date) continue;
      posts.push({
        id: p.id,
        title: p.title,
        url: p.canonical_url ?? `https://${subdomain}.substack.com/p/${p.slug ?? ""}`,
        postDate: p.post_date,
      });
    }
    if (page.length < 50) break;
  }
  return posts;
}

export type SubstackSyncResult = { status: "ok"; checked: number; marked: { id: string; title: string }[] } | { status: "not_connected" } | { status: "error"; error: string };

/** Marks documents that are live on Substack as published. Never un-publishes anything. */
export async function syncSubstackPublished(supabase: SupabaseClient, userId?: string): Promise<SubstackSyncResult> {
  const account = await getAccount(supabase, "substack", userId);
  const sub = account?.meta.subdomain as string | undefined;
  if (!account || !sub) return { status: "not_connected" };
  try {
    const posts = await fetchSubstackPosts(sub);
    let q = supabase.from("documents").select("id,title,substack_post_id,published_at").is("deleted_at", null).is("published_at", null).order("updated_at", { ascending: false }).limit(1000);
    if (userId) q = q.eq("user_id", userId);
    const { data: docs, error } = await q;
    if (error) throw new Error(/published_at|substack_post_id/.test(error.message) ? "Run the latest database update (supabase/migrations/0017_document_published.sql) first." : error.message);
    const matches = matchPublished((docs ?? []) as DocForMatch[], posts);
    for (const m of matches) {
      await supabase
        .from("documents")
        .update({ published_at: m.post.postDate, published_url: m.post.url, substack_post_id: m.post.id })
        .eq("id", m.docId);
    }
    const titles = new Map((docs ?? []).map((d) => [d.id as string, d.title as string]));
    return { status: "ok", checked: posts.length, marked: matches.map((m) => ({ id: m.docId, title: titles.get(m.docId) ?? m.post.title })) };
  } catch (e) {
    return { status: "error", error: (e as Error).message };
  }
}
