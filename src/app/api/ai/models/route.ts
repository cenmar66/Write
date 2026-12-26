import { buildModelCatalog } from "@/lib/ai/catalog";
import { normalizeLocalEndpoints } from "@/lib/ai/models";
import { requireOwner } from "@/lib/ai/server";

export const maxDuration = 30;

/**
 * The live model picker list: Claude's models, every configured cloud
 * provider's models (asked from the provider), and each local endpoint's
 * models (asked from the endpoint). Providers without a key are reported
 * as unconfigured so Settings can say which key would turn them on.
 */
export async function GET() {
  const auth = await requireOwner();
  if ("denied" in auth) return auth.denied;
  const { data } = await auth.supabase.from("user_settings").select("ai_local_endpoints").maybeSingle();
  const endpoints = normalizeLocalEndpoints(data?.ai_local_endpoints);
  const catalog = await buildModelCatalog(endpoints);
  return Response.json({ ...catalog, endpoints });
}
