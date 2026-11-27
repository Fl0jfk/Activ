import type { BroadcastRecipient } from "@/lib/broadcast-types";
import type { ClubData, Intervenant, RegistrationApplication } from "@/lib/club-data";
import { getApplicationDisciplineIds } from "@/lib/dossier-workflow";

/** Membre du bureau (organigramme du site) : seules ces informations servent à l'envoi. */
export type BureauContact = { id: string; fullName: string; role: string; email: string };

export type MemberEmailAudience = {
  /** `null` ou omis = tous les adhérents approuvés */
  disciplineId?: string | null;
  /** Une seule adresse e-mail (adhérent approuvé ou intervenant). Prioritaire sur la discipline. */
  recipientEmail?: string | null;
  /**
   * `include` : ajoute les intervenants aux adhérents (envoi à « tous ») ;
   * `only` : uniquement les intervenants ; omis ou `none` : adhérents seulement.
   */
  intervenants?: "include" | "only" | "none";
  /** Un seul intervenant, par son identifiant. Prioritaire sur tout le reste. */
  intervenantId?: string | null;
  /** Membres du bureau du site (avec ou sans adresse) : nécessaire dès qu'un envoi les concerne. */
  bureauMembers?: BureauContact[];
  /** Comme `intervenants`, pour les membres du bureau (qui ne sont pas forcément adhérents). */
  bureau?: "include" | "only" | "none";
  /** Un seul membre du bureau, par son identifiant. Prioritaire sur tout le reste. */
  bureauMemberId?: string | null;
  /**
   * E-mails automatiques (annulation de séance…) : les intervenants n'en reçoivent jamais,
   * même s'ils sont aussi inscrits comme adhérents.
   */
  excludeIntervenants?: boolean;
};

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

function isApprovedApplication(app: RegistrationApplication): boolean {
  return app.status === "approved" && Boolean(app.email?.trim());
}

function applicationName(app: RegistrationApplication): string {
  return (
    app.fullName?.trim() ||
    [app.firstName, app.lastName].filter(Boolean).join(" ").trim() ||
    ""
  );
}

/**
 * Un dossier compte pour une activité dès qu'elle figure dans la discipline principale,
 * les activités multiples du dossier ou le bulletin d'adhésion signé.
 */
function applicationMatchesDiscipline(
  app: RegistrationApplication,
  disciplineId: string,
): boolean {
  return getApplicationDisciplineIds(app).includes(disciplineId);
}

function intervenantsWithEmail(clubData: ClubData): Intervenant[] {
  return clubData.intervenants.filter((entry) => entry.email.trim().length > 0);
}

/** Adresses des intervenants (liste du bureau) et des comptes au rôle « coach ». */
function intervenantEmailSet(clubData: ClubData): Set<string> {
  const emails = new Set<string>();
  for (const entry of intervenantsWithEmail(clubData)) emails.add(normalizeEmail(entry.email));
  for (const member of clubData.members) {
    if (member.role === "coach" && member.email?.trim()) emails.add(normalizeEmail(member.email));
  }
  return emails;
}

/**
 * Destinataires uniques (adresse + nom) : adhérents approuvés (tous, filtrés par discipline ou une
 * seule personne) et, selon `audience`, les intervenants. Source de vérité de l'écran « Communication ».
 */
export function collectApprovedMemberRecipients(
  clubData: ClubData,
  audience: MemberEmailAudience = {},
): BroadcastRecipient[] {
  const disciplineId = audience.disciplineId?.trim() || null;
  const recipientEmail = audience.recipientEmail?.trim()
    ? normalizeEmail(audience.recipientEmail)
    : null;
  const intervenantId = audience.intervenantId?.trim() || null;
  const intervenantMode = audience.intervenants ?? "none";
  const bureauMode = audience.bureau ?? "none";
  const bureauMemberId = audience.bureauMemberId?.trim() || null;
  const bureauWithEmail = (audience.bureauMembers ?? []).filter((entry) => entry.email.trim().length > 0);

  const found = new Map<string, BroadcastRecipient>();
  const add = (email: string, name: string, kind: "adherent" | "intervenant" | "bureau") => {
    const key = normalizeEmail(email);
    const existing = found.get(key);
    if (!existing) {
      found.set(key, { email: key, name: name || key, kind });
    } else if (existing.name === key && name) {
      existing.name = name;
    }
  };

  if (intervenantId) {
    const entry = intervenantsWithEmail(clubData).find((item) => item.id === intervenantId);
    if (entry) add(entry.email, entry.name.trim(), "intervenant");
    return [...found.values()];
  }

  if (bureauMemberId) {
    const entry = bureauWithEmail.find((item) => item.id === bureauMemberId);
    if (entry) add(entry.email, entry.fullName.trim(), "bureau");
    return [...found.values()];
  }

  const includeAdherents =
    (intervenantMode !== "only" && bureauMode !== "only") || Boolean(recipientEmail);
  if (includeAdherents) {
    const applications = clubData.applications
      .filter(isApprovedApplication)
      .filter(
        (app) =>
          Boolean(recipientEmail) ||
          !disciplineId ||
          applicationMatchesDiscipline(app, disciplineId),
      );
    for (const app of applications) {
      add(app.email, applicationName(app), "adherent");
    }

    // Les membres saisis à la main n'ont pas d'activité : ils ne comptent que pour « tous »
    // ou pour un envoi à une seule personne.
    if (recipientEmail || !disciplineId) {
      for (const member of clubData.members) {
        if (member.membershipStatus === "approved" && member.email?.trim()) {
          add(member.email, member.fullName?.trim() ?? "", "adherent");
        }
      }
    }
  }

  const wantsIntervenants =
    Boolean(recipientEmail) ||
    intervenantMode === "only" ||
    (intervenantMode === "include" && !disciplineId);
  if (wantsIntervenants) {
    for (const entry of intervenantsWithEmail(clubData)) {
      add(entry.email, entry.name.trim(), "intervenant");
    }
  }

  const wantsBureau =
    Boolean(recipientEmail) ||
    bureauMode === "only" ||
    (bureauMode === "include" && !disciplineId);
  if (wantsBureau) {
    for (const entry of bureauWithEmail) {
      add(entry.email, entry.fullName.trim(), "bureau");
    }
  }

  if (audience.excludeIntervenants) {
    for (const email of intervenantEmailSet(clubData)) found.delete(email);
  }

  return [...found.values()]
    .filter((recipient) => !recipientEmail || recipient.email === recipientEmail)
    .sort((a, b) => a.name.localeCompare(b.name, "fr"));
}

/** Adresses uniques des dossiers approuvés (tous, filtrés par discipline ou une personne). */
export function collectApprovedMemberEmails(
  clubData: ClubData,
  audience: MemberEmailAudience = {},
): string[] {
  return collectApprovedMemberRecipients(clubData, audience)
    .map((recipient) => recipient.email)
    .sort();
}

export function countApprovedMemberEmails(
  clubData: ClubData,
  audience: MemberEmailAudience = {},
): number {
  return collectApprovedMemberRecipients(clubData, audience).length;
}