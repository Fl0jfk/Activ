"use client";

import { useCallback, useEffect, useState } from "react";
import { SectionCard, StatusMessage, type Feedback } from "@/components/bureau-ui";
import { fetchJson, jsonInit } from "@/lib/fetch-json";
import type { IntervenantSuggestion, IntervenantView } from "@/lib/intervenants";

type Row = {
  key: string;
  id: string | null;
  name: string;
  email: string;
  disciplines: string[];
};

type IntervenantsResponse = {
  intervenants: IntervenantView[];
  suggestions: IntervenantSuggestion[];
};

const ENDPOINT = "/api/club/intervenants";
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

let rowCounter = 0;
function nextKey(): string {
  rowCounter += 1;
  return `row-${rowCounter}`;
}

function toRows(list: IntervenantView[]): Row[] {
  return list.map((entry) => ({
    key: nextKey(),
    id: entry.id,
    name: entry.name,
    email: entry.email,
    disciplines: entry.disciplines,
  }));
}

function serialize(rows: Row[]): string {
  return JSON.stringify(rows.map((row) => [row.id, row.name.trim(), row.email.trim().toLowerCase()]));
}

type IntervenantsPanelProps = {
  /** Appelé après un enregistrement réussi (rafraîchit les raccourcis d'envoi). */
  onSaved?: () => void;
};

export default function IntervenantsPanel({ onSaved }: IntervenantsPanelProps) {
  const [rows, setRows] = useState<Row[]>([]);
  const [saved, setSaved] = useState("[]");
  const [suggestions, setSuggestions] = useState<IntervenantSuggestion[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [feedback, setFeedback] = useState<Feedback>(null);
  const [saving, setSaving] = useState(false);

  const apply = useCallback((data: IntervenantsResponse) => {
    const next = toRows(data.intervenants);
    setRows(next);
    setSaved(serialize(next));
    setSuggestions(data.suggestions);
  }, []);

  const load = useCallback(async () => {
    const result = await fetchJson<IntervenantsResponse>(ENDPOINT);
    if (!result.ok || !result.data) {
      setLoadError(result.message || "La liste des intervenants n’a pas pu être chargée.");
      return;
    }
    setLoadError("");
    apply(result.data);
    setLoaded(true);
  }, [apply]);

  useEffect(() => {
    let cancelled = false;
    void fetchJson<IntervenantsResponse>(ENDPOINT).then((result) => {
      if (cancelled) return;
      if (!result.ok || !result.data) {
        setLoadError(result.message || "La liste des intervenants n’a pas pu être chargée.");
        return;
      }
      apply(result.data);
      setLoaded(true);
    });
    return () => {
      cancelled = true;
    };
  }, [apply]);

  const dirty = serialize(rows) !== saved;
  const missingEmailCount = rows.filter((row) => !row.email.trim()).length;

  function updateRow(key: string, patch: Partial<Row>) {
    setRows((current) => current.map((row) => (row.key === key ? { ...row, ...patch } : row)));
    setFeedback(null);
  }

  function removeRow(key: string) {
    setRows((current) => current.filter((row) => row.key !== key));
    setFeedback(null);
  }

  function addRow(name = "", disciplines: string[] = []) {
    setRows((current) => [...current, { key: nextKey(), id: null, name, email: "", disciplines }]);
    setSuggestions((current) => current.filter((entry) => entry.name !== name));
    setFeedback(null);
  }

  async function handleSave() {
    if (saving) return;
    const problem = rows.find((row) => !row.name.trim())
      ? "Indiquez le nom de chaque intervenant, ou supprimez la ligne vide."
      : rows.find((row) => row.email.trim() && !EMAIL_PATTERN.test(row.email.trim()))
        ? "Une adresse e-mail n’est pas valide. Vérifiez les lignes en rouge."
        : null;
    if (problem) {
      setFeedback({ tone: "error", text: problem });
      return;
    }
    setSaving(true);
    setFeedback(null);
    try {
      const result = await fetchJson<IntervenantsResponse>(
        ENDPOINT,
        jsonInit("PUT", {
          intervenants: rows.map((row) => ({ id: row.id, name: row.name, email: row.email })),
        }),
      );
      if (!result.ok || !result.data) {
        setFeedback({ tone: "error", text: result.message || "L’enregistrement a échoué." });
        return;
      }
      apply(result.data);
      setFeedback({ tone: "success", text: result.message || "Les intervenants ont été enregistrés." });
      onSaved?.();
    } finally {
      setSaving(false);
    }
  }

  return (
    <SectionCard
      eyebrow="Annuaire"
      title="Intervenants"
      description="Les intervenants (professeurs, coachs) ne reçoivent pas les e-mails automatiques destinés aux adhérents. Ils reçoivent seulement vos messages groupés : « Tout le monde », « Tous les intervenants » ou « Un intervenant »."
    >
      {loadError ? (
        <div className="space-y-3">
          <StatusMessage feedback={{ tone: "error", text: loadError }} />
          <button
            type="button"
            onClick={() => {
              setLoadError("");
              void load();
            }}
            className="btn btn-outline btn-sm"
          >
            Réessayer
          </button>
        </div>
      ) : !loaded ? (
        <p className="text-sm font-semibold text-slate-600">Chargement…</p>
      ) : (
        <div className="space-y-4">
          {rows.length === 0 ? (
            <p className="rounded-xl bg-slate-50 p-4 text-sm text-slate-700">
              Aucun intervenant pour l’instant. Ajoutez-en un ci-dessous.
            </p>
          ) : (
            <ul className="space-y-3">
              {rows.map((row) => {
                const emailInvalid = Boolean(row.email.trim()) && !EMAIL_PATTERN.test(row.email.trim());
                return (
                  <li key={row.key} className="rounded-2xl border border-slate-200 bg-white p-4">
                    <div className="grid gap-3 sm:grid-cols-2">
                      <div>
                        <label htmlFor={`${row.key}-name`} className="field-label">
                          Nom
                        </label>
                        <input
                          id={`${row.key}-name`}
                          value={row.name}
                          onChange={(event) => updateRow(row.key, { name: event.target.value })}
                          disabled={saving}
                          className="field"
                          autoComplete="off"
                          maxLength={120}
                        />
                      </div>
                      <div>
                        <label htmlFor={`${row.key}-email`} className="field-label">
                          Adresse e-mail
                        </label>
                        <input
                          id={`${row.key}-email`}
                          type="email"
                          inputMode="email"
                          value={row.email}
                          onChange={(event) => updateRow(row.key, { email: event.target.value })}
                          disabled={saving}
                          className={`field ${emailInvalid ? "border-red-500" : ""}`}
                          aria-invalid={emailInvalid}
                          autoComplete="off"
                          placeholder="prenom.nom@exemple.fr"
                          maxLength={200}
                        />
                        {emailInvalid ? (
                          <p className="mt-1 text-sm font-semibold text-red-700">Adresse e-mail non valide.</p>
                        ) : null}
                      </div>
                    </div>
                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                      <p className="text-sm text-slate-600">
                        {row.disciplines.length > 0 ? `Activités : ${row.disciplines.join(", ")}` : "Aucune activité liée"}
                        {!row.email.trim() ? (
                          <span className="ml-2 font-semibold text-amber-700">· adresse à renseigner</span>
                        ) : null}
                      </p>
                      <button
                        type="button"
                        onClick={() => removeRow(row.key)}
                        disabled={saving}
                        className="btn btn-ghost btn-sm"
                      >
                        Retirer
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}

          {suggestions.length > 0 ? (
            <div className="rounded-2xl bg-brand-blue/5 p-4">
              <p className="text-sm font-semibold text-slate-800">
                Enseignants cités sur le site, pas encore dans la liste :
              </p>
              <div className="mt-2 flex flex-wrap gap-2">
                {suggestions.map((entry) => (
                  <button
                    key={entry.name}
                    type="button"
                    onClick={() => addRow(entry.name, entry.disciplines)}
                    disabled={saving}
                    className="btn btn-outline btn-sm"
                  >
                    + {entry.name}
                  </button>
                ))}
              </div>
            </div>
          ) : null}

          <div className="flex flex-wrap items-center gap-3">
            <button type="button" onClick={() => addRow()} disabled={saving} className="btn btn-outline">
              Ajouter un intervenant
            </button>
            <button
              type="button"
              onClick={() => void handleSave()}
              disabled={saving || !dirty}
              className="btn btn-primary"
            >
              {saving ? "Enregistrement…" : "Enregistrer les intervenants"}
            </button>
            {dirty && !saving ? (
              <span className="text-sm font-semibold text-amber-700">Modifications non enregistrées</span>
            ) : null}
          </div>

          {missingEmailCount > 0 && !dirty ? (
            <p className="text-sm text-slate-600">
              {missingEmailCount} intervenant{missingEmailCount > 1 ? "s n’ont" : " n’a"} pas d’adresse :
              {missingEmailCount > 1 ? " ils ne recevront" : " il ne recevra"} pas vos messages.
            </p>
          ) : null}

          <div aria-live="polite">
            <StatusMessage feedback={feedback} />
          </div>
        </div>
      )}
    </SectionCard>
  );
}
