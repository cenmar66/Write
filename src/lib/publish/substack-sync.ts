import type { SupabaseClient } from "@supabase/supabase-js";
import { getAccount } from "./accounts";

// Finds which of your documents are already published on Substack, so they stop showing as drafts.
// Reads your publication's public archive (the list readers see), so it needs no extra permission.

/** id is null when the post came from the RSS feed, which doesn't include it. */
export type SubstackPost = { id: number | null; title: string; url: string; postDate: string };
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
  const used = new Set<string>(); // by URL: every post has one
  const byId = new Map(posts.filter((p) => p.id !== null).map((p) => [p.id, p]));
  for (const d of docs) {
    if (d.published_at || d.substack_post_id === null) continue;
    const p = byId.get(Number(d.substack_post_id));
    if (p && !used.has(p.url)) {
      out.push({ docId: d.id, post: p });
      used.add(p.url);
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
    if (p && !used.has(p.url)) {
      out.push({ docId: d.id, post: p });
      used.add(p.url);
    }
  }
  return out;
}

type ArchivePost = { id: number; title?: string; canonical_url?: string; slug?: string; post_date?: string; type?: string };

// Substack is picky about who asks: look like a normal browser visit.
const HEADERS = {
  Accept: "application/json, text/plain, */*",
  "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36",
};

async function failure(res: Response, what: string) {
  const body = (await res.text().catch(() => "")).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().slice(0, 140);
  return `${what} (HTTP ${res.status}${body ? `: ${body}` : ""})`;
}

/** The archive readers see on your site, 12 posts a page like Substack's own pages ask for it. */
export async function fetchArchive(subdomain: string, cookie?: string | null): Promise<SubstackPost[]> {
  const posts: SubstackPost[] = [];
  const headers: Record<string, string> = { ...HEADERS, Referer: `https://${subdomain}.substack.com/archive` };
  if (cookie) headers.Cookie = cookie.includes("=") ? cookie : `substack.sid=${cookie}`;
  for (let offset = 0; offset < 600; offset += 12) {
    const res = await fetch(`https://${subdomain}.substack.com/api/v1/archive?sort=new&search=&offset=${offset}&limit=12`, { headers, cache: "no-store" });
    if (!res.ok) {
      if (posts.length) break; // keep what we have
      throw new Error(await failure(res, "the archive"));
    }
    const page = (await res.json()) as ArchivePost[];
    if (!Array.isArray(page) || !page.length) break;
    for (const p of page) {
      if (!p?.id || !p.title || !p.post_date) continue;
      posts.push({ id: p.id, title: p.title, url: p.canonical_url ?? `https://${subdomain}.substack.com/p/${p.slug ?? ""}`, postDate: p.post_date });
    }
  }
  return posts;
}

const decode = (s: string) =>
  s
    .replace(/^<!\[CDATA\[([\s\S]*)\]\]>$/, "$1")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .trim();

/** Posts from an RSS feed (Substack's /feed holds your most recent ones). */
export function parseRss(xml: string): SubstackPost[] {
  const posts: SubstackPost[] = [];
  for (const [, item] of xml.matchAll(/<item\b[^>]*>([\s\S]*?)<\/item>/g)) {
    const tag = (name: string) => decode(item.match(new RegExp(`<${name}\\b[^>]*>([\\s\\S]*?)<\\/${name}>`))?.[1] ?? "");
    const title = tag("title");
    const url = tag("link") || tag("guid");
    const date = Date.parse(tag("pubDate"));
    if (title && url && !Number.isNaN(date)) posts.push({ id: null, title, url, postDate: new Date(date).toISOString() });
  }
  return posts;
}

export async function fetchRss(subdomain: string): Promise<SubstackPost[]> {
  const res = await fetch(`https://${subdomain}.substack.com/feed`, { headers: { ...HEADERS, Accept: "application/rss+xml, application/xml, text/xml" }, cache: "no-store" });
  if (!res.ok) throw new Error(await failure(res, "the RSS feed"));
  return parseRss(await res.text());
}

/** The posts on your profile (substack.com/@you/posts), whichever publication they're in. */
export async function fetchProfilePosts(userId: string, cookie?: string | null): Promise<SubstackPost[]> {
  const posts: SubstackPost[] = [];
  const headers: Record<string, string> = { ...HEADERS, Referer: "https://substack.com/" };
  if (cookie) headers.Cookie = cookie.includes("=") ? cookie : `substack.sid=${cookie}`;
  for (let offset = 0; offset < 600; offset += 25) {
    const res = await fetch(`https://substack.com/api/v1/profile/posts?profile_user_id=${encodeURIComponent(userId)}&offset=${offset}&limit=25`, { headers, cache: "no-store" });
    if (!res.ok) {
      if (posts.length) break;
      throw new Error(await failure(res, "your profile's posts"));
    }
    const body = (await res.json()) as { posts?: ArchivePost[] } | ArchivePost[];
    const page = Array.isArray(body) ? body : (body.posts ?? []);
    if (!page.length) break;
    for (const p of page) {
      if (!p?.id || !p.title || !p.post_date || !p.canonical_url) continue;
      posts.push({ id: p.id, title: p.title, url: p.canonical_url, postDate: p.post_date });
    }
    if (page.length < 25) break;
  }
  return posts;
}

/**
 * Your published posts. Tries, in order: your publication's archive, your profile's posts,
 * and your publication's RSS feed. The first that answers with posts wins.
 */
export async function fetchSubstackPosts(subdomain: string, cookie?: string | null, userId?: string | null): Promise<SubstackPost[]> {
  const tried: string[] = [];
  const sources: [string, () => Promise<SubstackPost[]>][] = [
    ["the archive", () => fetchArchive(subdomain, cookie)],
    ...(userId ? ([["your profile", () => fetchProfilePosts(userId, cookie)]] as [string, () => Promise<SubstackPost[]>][]) : []),
    ["the RSS feed", () => fetchRss(subdomain)],
  ];
  for (const [name, load] of sources) {
    try {
      const posts = await load();
      if (posts.length) return posts;
      tried.push(`${name} (no posts)`);
    } catch (e) {
      tried.push((e as Error).message);
    }
  }
  throw new Error(`Substack: couldn't read your published posts. Tried ${tried.join("; ")}.`);
}

export type SubstackSyncResult = { status: "ok"; checked: number; marked: { id: string; title: string }[] } | { status: "not_connected" } | { status: "error"; error: string };

/** Marks documents that are live on Substack as published. Never un-publishes anything. */
export async function syncSubstackPublished(supabase: SupabaseClient, userId?: string): Promise<SubstackSyncResult> {
  const account = await getAccount(supabase, "substack", userId);
  const sub = account?.meta.subdomain as string | undefined;
  if (!account || !sub) return { status: "not_connected" };
  try {
    const posts = await fetchSubstackPosts(sub, account.token, account.accountId);
    let q = supabase.from("documents").select("id,title,substack_post_id,published_at").is("deleted_at", null).is("published_at", null).order("updated_at", { ascending: false }).limit(1000);
    if (userId) q = q.eq("user_id", userId);
    const { data: docs, error } = await q;
    if (error) throw new Error(/published_at|substack_post_id/.test(error.message) ? "Run the latest database update (supabase/migrations/0017_document_published.sql) first." : error.message);
    const matches = matchPublished((docs ?? []) as DocForMatch[], posts);
    for (const m of matches) {
      await supabase
        .from("documents")
        .update({ published_at: m.post.postDate, published_url: m.post.url, ...(m.post.id ? { substack_post_id: m.post.id } : {}) })
        .eq("id", m.docId);
    }
    const titles = new Map((docs ?? []).map((d) => [d.id as string, d.title as string]));
    return { status: "ok", checked: posts.length, marked: matches.map((m) => ({ id: m.docId, title: titles.get(m.docId) ?? m.post.title })) };
  } catch (e) {
    return { status: "error", error: (e as Error).message };
  }
}
