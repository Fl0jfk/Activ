import { NextRequest } from "next/server";
import { requireClubOps } from "@/lib/api-auth";
import { jsonError, jsonOk } from "@/lib/api-response";
import { readClubData, updateClubData } from "@/lib/club-data";
import {
  applyIntervenantsPayload,
  buildIntervenantViews,
  parseIntervenantsPayload,
} from "@/lib/intervenants";
import { readSiteData } from "@/lib/site-data";

export const dynamic = "force-dynamic";

export async function GET() {
  const auth = await requireClubOps();
  if (!auth.ok) {
    return auth.response;
  }
  try {
    const [clubData, siteData] = await Promise.all([readClubData(), readSiteData()]);
    return jsonOk(buildIntervenantViews(clubData.intervenants, siteData));
  } catch (error) {
    console.error("intervenants GET failed", error);
    return jsonError("La liste des intervenants n’a pas pu être chargée.", 500);
  }
}

/** Remplace la liste des intervenants (noms et adresses e-mail) par celle envoyée par le bureau. */
export async function PUT(request: NextRequest) {
  const auth = await requireClubOps();
  if (!auth.ok) {
    return auth.response;
  }

  let payload: { intervenants?: unknown };
  try {
    payload = (await request.json()) as typeof payload;
  } catch {
    return jsonError("Requête invalide.", 400);
  }

  const parsed = parseIntervenantsPayload(payload.intervenants);
  if (!parsed.ok) {
    return jsonError(parsed.message, 400);
  }

  try {
    const now = new Date().toISOString();
    await updateClubData((data) => {
      data.intervenants = applyIntervenantsPayload(data.intervenants, parsed.entries, now);
    });
    const [clubData, siteData] = await Promise.all([readClubData(), readSiteData()]);
    return jsonOk({
      message: "Les intervenants ont été enregistrés.",
      ...buildIntervenantViews(clubData.intervenants, siteData),
    });
  } catch (error) {
    console.error("intervenants PUT failed", error);
    return jsonError("L’enregistrement a échoué. Réessayez dans quelques instants.", 500);
  }
}
