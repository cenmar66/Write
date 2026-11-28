import { requireOwner } from "@/lib/ai/server";
import { syncSubstackPublished } from "@/lib/publish/substack-sync";

export const maxDuration = 60;

/** Checks your Substack for posts that are live and marks their documents as published. */
export async function POST() {
  const auth = await requireOwner();
  if ("denied" in auth) return auth.denied;
  return Response.json(await syncSubstackPublished(auth.supabase));
}
