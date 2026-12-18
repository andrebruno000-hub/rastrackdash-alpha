import type { NextRequest } from "next/server";
import { GET as handleGoSlug } from "../../go/[slug]/route";

export const dynamic = "force-dynamic";

/**
 * [ALPHA COMPATIBILITY ALIAS — STATIC ROUTE]
 * Mantém os anúncios ativos da CNAC (/r/cnac) 100% funcionais sem conflitar
 * com a rota dinâmica pública do autor em `(public)/r/[token]` (v1.9.0).
 * Novos clientes devem usar `/go/<slug>`.
 */
export async function GET(request: NextRequest) {
  return handleGoSlug(request, {
    params: Promise.resolve({ slug: "cnac" }),
  });
}
