import { NextRequest } from "next/server";
import { requireClubOps } from "@/lib/api-auth";
import { jsonError, jsonOk } from "@/lib/api-response";
import { cleanLine, isValidEmailAddress } from "@/lib/input-validation";
import { readSiteData, writeSiteData } from "@/lib/site-data";

export const dynamic = "force-dynamic";

type BureauContactView = { id: string; fullName: string; role: string; email: string };

function toViews(
  members: { id: string; fullName: string; role: string; email: string }[],
): BureauContactView[] {
  return members.map((member) => ({
    id: member.id,
    fullName: member.fullName,
    role: member.role,
    email: member.email,
  }));
}

export async function GET() {
  const auth = await requireClubOps();
  if (!auth.ok) {
    return auth.response;
  }
  try {
    const siteData = await readSiteData();
    return jsonOk({ members: toViews(siteData.association.organisation.boardMembers) });
  } catch (error) {
    console.error("bureau-contacts GET failed", error);
    return jsonError("La liste du bureau n’a pas pu être chargée.", 500);
  }
}

/**
 * Met à jour uniquement les adresses e-mail des membres du bureau (organigramme du site).
 * Les noms, fonctions, ajouts et retraits restent réservés au président (Contenu du site).
 */
export async function PUT(request: NextRequest) {
  const auth = await requireClubOps();
  if (!auth.ok) {
    return auth.response;
  }

  let payload: { members?: unknown };
  try {
    payload = (await request.json()) as typeof payload;
  } catch {
    return jsonError("Requête invalide.", 400);
  }
  if (!Array.isArray(payload.members) || payload.members.length > 200) {
    return jsonError("Liste de membres invalide.", 400);
  }

  const emailsById = new Map<string, string>();
  const seenEmails = new Set<string>();
  for (const item of payload.members) {
    const record = (item && typeof item === "object" ? item : {}) as Record<string, unknown>;
    const id = typeof record.id === "string" ? record.id.trim() : "";
    const email = cleanLine(record.email, 200).toLowerCase();
    if (!id) return jsonError("Liste de membres invalide.", 400);
    if (email && !isValidEmailAddress(email)) {
      return jsonError(`L’adresse « ${email} » n’est pas valide.`, 400);
    }
    if (email) {
      if (seenEmails.has(email)) {
        return jsonError(`L’adresse ${email} est utilisée par deux membres du bureau.`, 400);
      }
      seenEmails.add(email);
    }
    emailsById.set(id, email);
  }

  try {
    // Lecture juste avant l'écriture : on part des données les plus récentes du site.
    const siteData = await readSiteData();
    siteData.association.organisation.boardMembers = siteData.association.organisation.boardMembers.map(
      (member) => (emailsById.has(member.id) ? { ...member, email: emailsById.get(member.id) ?? "" } : member),
    );
    await writeSiteData(siteData);
    return jsonOk({
      message: "Les adresses du bureau ont été enregistrées.",
      members: toViews(siteData.association.organisation.boardMembers),
    });
  } catch (error) {
    console.error("bureau-contacts PUT failed", error);
    return jsonError("L’enregistrement a échoué. Réessayez dans quelques instants.", 500);
  }
}
