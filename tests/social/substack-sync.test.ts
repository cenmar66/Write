import { afterEach, expect, it, vi } from "vitest";
import { fetchSubstackPosts, matchPublished, normalizeTitle } from "@/lib/publish/substack-sync";

const post = (id: number, title: string) => ({ id, title, url: `https://x.substack.com/p/${id}`, postDate: "2026-11-01T10:00:00Z" });
const doc = (id: string, title: string, over: Partial<{ substack_post_id: number | null; published_at: string | null }> = {}) => ({
  id, title, substack_post_id: null, published_at: null, ...over,
});

it("titles match loosely", () => {
  expect(normalizeTitle("Your Attention Is the New Wealth!")).toBe(normalizeTitle("your attention is the new wealth"));
  expect(normalizeTitle("We’re Light Beings — in Bio-Suits")).toBe(normalizeTitle("Were light beings in bio suits"));
  expect(normalizeTitle("Qué es el éxito?")).toBe("que es el exito");
});

it("matches by saved Substack id first, then by title", () => {
  const posts = [post(11, "A brand new title"), post(22, "The Year I Ate Cold Rice"), post(33, "Unrelated")];
  const docs = [
    doc("d1", "Old working title", { substack_post_id: 11 }), // renamed on Substack: id still matches
    doc("d2", "The year I ate cold rice."),
    doc("d3", "Still a draft"),
    doc("d4", "Unrelated", { published_at: "2026-10-01T00:00:00Z" }), // already marked: left alone
    doc("d5", "Untitled"),
  ];
  expect(matchPublished(docs, posts).map((m) => [m.docId, m.post.id])).toEqual([
    ["d1", 11],
    ["d2", 22],
  ]);
});

it("one post marks only one document (the newest copy)", () => {
  const m = matchPublished([doc("new", "Motivation Is a Houseguest"), doc("old", "Motivation is a houseguest")], [post(5, "Motivation Is a Houseguest")]);
  expect(m.map((x) => x.docId)).toEqual(["new"]);
});

afterEach(() => vi.unstubAllGlobals());
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status });
const archivePost = (i: number) => ({ id: i, title: `Post ${i}`, slug: `post-${i}`, post_date: "2026-11-01T00:00:00Z", canonical_url: `https://x.com/p/post-${i}` });

it("reads the archive 12 posts at a time, like Substack's own pages", async () => {
  const calls: string[] = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string) => {
    calls.push(url);
    const offset = Number(new URL(url).searchParams.get("offset"));
    if (offset === 0) return json(Array.from({ length: 12 }, (_, i) => archivePost(i + 1)));
    if (offset === 12) return json([{ id: 99, title: "Last one", slug: "last", post_date: "2026-01-01T00:00:00Z" }, { id: 100, title: "", post_date: null }]);
    return json([]);
  }));
  const posts = await fetchSubstackPosts("mastery");
  expect(calls[0]).toBe("https://mastery.substack.com/api/v1/archive?sort=new&search=&offset=0&limit=12");
  expect(posts).toHaveLength(13);
  expect(posts[12]).toMatchObject({ id: 99, url: "https://mastery.substack.com/p/last" });
});

it("falls back to your profile's posts when the archive refuses", async () => {
  vi.stubGlobal("fetch", vi.fn(async (url: string) => {
    if (url.includes("/api/v1/archive")) return json({ error: "Bad request" }, 400);
    if (url.startsWith("https://substack.com/api/v1/profile/posts?profile_user_id=42")) return json({ posts: [archivePost(7)] });
    return json({}, 404);
  }));
  expect((await fetchSubstackPosts("mastery", null, "42")).map((p) => p.title)).toEqual(["Post 7"]);
});

it("falls back to the RSS feed, and explains every failure if all are refused", async () => {
  const rss = `<?xml version="1.0"?><rss><channel><title>Mastery</title>
    <item><title><![CDATA[Your Attention Is the New Wealth]]></title><link>https://mastery.substack.com/p/attention</link><pubDate>Tue, 18 Nov 2026 14:00:00 GMT</pubDate></item>
    <item><title>Rock &amp; Roll</title><link>https://mastery.substack.com/p/rock</link><pubDate>Mon, 10 Nov 2026 09:00:00 GMT</pubDate></item>
  </channel></rss>`;
  vi.stubGlobal("fetch", vi.fn(async (url: string) => (url.endsWith("/feed") ? new Response(rss, { status: 200 }) : json({ error: "nope" }, 400))));
  const posts = await fetchSubstackPosts("mastery", null, "42");
  expect(posts).toEqual([
    { id: null, title: "Your Attention Is the New Wealth", url: "https://mastery.substack.com/p/attention", postDate: "2026-11-18T14:00:00.000Z" },
    { id: null, title: "Rock & Roll", url: "https://mastery.substack.com/p/rock", postDate: "2026-11-10T09:00:00.000Z" },
  ]);
  // RSS posts have no id, but still match by title
  expect(matchPublished([doc("d1", "Your attention is the new wealth")], posts)[0]?.post.url).toBe("https://mastery.substack.com/p/attention");

  vi.stubGlobal("fetch", vi.fn(async () => json({ error: "Invalid request" }, 400)));
  await expect(fetchSubstackPosts("mastery", null, "42")).rejects.toThrow(/archive \(HTTP 400.*profile's posts \(HTTP 400.*RSS feed \(HTTP 400/);
});
