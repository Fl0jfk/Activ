import type { Intervenant } from "@/lib/club-data";
import { randomId } from "@/lib/ids";
import { cleanLine, isValidEmailAddress } from "@/lib/input-validation";
import type { AssociationData } from "@/lib/site-data-types";

export const INTERVENANTS_MAX = 100;
const NAME_MAX = 120;
const EMAIL_MAX = 200;

export type IntervenantView = {
  id: string;
  name: string;
  email: string;
  /** Activités où ce nom figure comme enseignant (lecture seule, déduit du site). */
  disciplines: string[];
};

export type IntervenantSuggestion = {
  name: string;
  disciplines: string[];
};

export function normalizeIntervenantName(name: string): string {
  return name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

/** Enseignants cités sur le site (activités et planning), avec les activités concernées. */
export function teachersFromSite(
  siteData: Pick<AssociationData, "disciplines" | "schedule">,
): Map<string, { name: string; disciplines: string[] }> {
  const result = new Map<string, { name: string; disciplines: string[] }>();
  const add = (rawName: string | undefined, disciplineName: string) => {
    const name = (rawName ?? "").trim();
    if (!name) return;
    const key = normalizeIntervenantName(name);
    const entry = result.get(key) ?? { name, disciplines: [] };
    if (!entry.disciplines.includes(disciplineName)) entry.disciplines.push(disciplineName);
    result.set(key, entry);
  };
  for (const discipline of siteData.disciplines) {
    const names = discipline.teachers.length > 0 ? discipline.teachers : [discipline.teacher];
    for (const name of names) add(name, discipline.name);
  }
  for (const slot of siteData.schedule) {
    const discipline = siteData.disciplines.find((entry) => entry.id === slot.disciplineId);
    if (discipline) add(slot.teacherName, discipline.name);
  }
  return result;
}

export function buildIntervenantViews(
  intervenants: Intervenant[],
  siteData: Pick<AssociationData, "disciplines" | "schedule">,
): { intervenants: IntervenantView[]; suggestions: IntervenantSuggestion[] } {
  const teachers = teachersFromSite(siteData);
  const known = new Set<string>();
  const views = intervenants.map((entry) => {
    const key = normalizeIntervenantName(entry.name);
    known.add(key);
    return {
      id: entry.id,
      name: entry.name,
      email: entry.email,
      disciplines: teachers.get(key)?.disciplines ?? [],
    };
  });
  const suggestions = [...teachers.entries()]
    .filter(([key]) => !known.has(key))
    .map(([, value]) => value)
    .sort((a, b) => a.name.localeCompare(b.name, "fr"));
  return { intervenants: views, suggestions };
}

export type IntervenantsParseResult =
  | { ok: true; entries: { id: string | null; name: string; email: string }[] }
  | { ok: false; message: string };

/** Valide la liste envoyée par le bureau (noms obligatoires, adresses valides et uniques). */
export function parseIntervenantsPayload(raw: unknown): IntervenantsParseResult {
  if (!Array.isArray(raw)) return { ok: false, message: "Liste d’intervenants invalide." };
  if (raw.length > INTERVENANTS_MAX) {
    return { ok: false, message: `Maximum ${INTERVENANTS_MAX} intervenants.` };
  }
  const entries: { id: string | null; name: string; email: string }[] = [];
  const seenEmails = new Set<string>();
  const seenNames = new Set<string>();
  for (const item of raw) {
    const record = (item && typeof item === "object" ? item : {}) as Record<string, unknown>;
    const name = cleanLine(record.name, NAME_MAX);
    const email = cleanLine(record.email, EMAIL_MAX).toLowerCase();
    const id = typeof record.id === "string" && record.id.trim() ? record.id.trim() : null;
    if (!name) return { ok: false, message: "Chaque intervenant doit avoir un nom." };
    if (email && !isValidEmailAddress(email)) {
      return { ok: false, message: `L’adresse e-mail de ${name} n’est pas valide.` };
    }
    if (email) {
      if (seenEmails.has(email)) {
        return { ok: false, message: `L’adresse ${email} est utilisée par deux intervenants.` };
      }
      seenEmails.add(email);
    }
    const nameKey = normalizeIntervenantName(name);
    if (seenNames.has(nameKey)) {
      return { ok: false, message: `${name} apparaît deux fois dans la liste.` };
    }
    seenNames.add(nameKey);
    entries.push({ id, name, email });
  }
  return { ok: true, entries };
}

/** Applique la liste validée en conservant les identifiants existants. */
export function applyIntervenantsPayload(
  current: Intervenant[],
  entries: { id: string | null; name: string; email: string }[],
  now: string,
): Intervenant[] {
  const byId = new Map(current.map((entry) => [entry.id, entry]));
  const usedIds = new Set<string>();
  return entries.map((entry) => {
    const previous = entry.id ? byId.get(entry.id) : undefined;
    const id = previous && !usedIds.has(previous.id) ? previous.id : randomId("int");
    usedIds.add(id);
    const unchanged = previous && previous.name === entry.name && previous.email === entry.email;
    return {
      id,
      name: entry.name,
      email: entry.email,
      updatedAt: unchanged ? previous.updatedAt : now,
    };
  });
}
