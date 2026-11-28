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
it("reads the public archive page by page", async () => {
  const calls: string[] = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string) => {
    calls.push(url);
    const offset = Number(new URL(url).searchParams.get("offset"));
    const page = offset === 0
      ? Array.from({ length: 50 }, (_, i) => ({ id: i + 1, title: `Post ${i + 1}`, slug: `post-${i + 1}`, post_date: "2026-11-01T00:00:00Z", canonical_url: `https://x.com/p/post-${i + 1}` }))
      : [{ id: 99, title: "Last one", slug: "last", post_date: "2026-01-01T00:00:00Z" }, { id: 100, title: "", post_date: null }];
    return new Response(JSON.stringify(page), { status: 200 });
  }));
  const posts = await fetchSubstackPosts("mastery");
  expect(calls[0]).toContain("https://mastery.substack.com/api/v1/archive?sort=new&offset=0&limit=50");
  expect(posts).toHaveLength(51);
  expect(posts[50]).toMatchObject({ id: 99, url: "https://mastery.substack.com/p/last" });
});
