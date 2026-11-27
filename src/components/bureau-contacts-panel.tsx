"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { SectionCard, StatusMessage, type Feedback } from "@/components/bureau-ui";
import { fetchJson, jsonInit } from "@/lib/fetch-json";

type Member = { id: string; fullName: string; role: string; email: string };
type MembersResponse = { members: Member[] };

const ENDPOINT = "/api/club/bureau-contacts";
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function serialize(members: Member[]): string {
  return JSON.stringify(members.map((member) => [member.id, member.email.trim().toLowerCase()]));
}

type BureauContactsPanelProps = {
  /** Appelé après un enregistrement réussi (rafraîchit les raccourcis d'envoi). */
  onSaved?: () => void;
};

export default function BureauContactsPanel({ onSaved }: BureauContactsPanelProps) {
  const [members, setMembers] = useState<Member[]>([]);
  const [saved, setSaved] = useState("[]");
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [feedback, setFeedback] = useState<Feedback>(null);
  const [saving, setSaving] = useState(false);

  const apply = useCallback((list: Member[]) => {
    setMembers(list);
    setSaved(serialize(list));
  }, []);

  const load = useCallback(async () => {
    const result = await fetchJson<MembersResponse>(ENDPOINT);
    if (!result.ok || !result.data) {
      setLoadError(result.message || "La liste du bureau n’a pas pu être chargée.");
      return;
    }
    setLoadError("");
    apply(result.data.members);
    setLoaded(true);
  }, [apply]);

  useEffect(() => {
    let cancelled = false;
    void fetchJson<MembersResponse>(ENDPOINT).then((result) => {
      if (cancelled) return;
      if (!result.ok || !result.data) {
        setLoadError(result.message || "La liste du bureau n’a pas pu être chargée.");
        return;
      }
      apply(result.data.members);
      setLoaded(true);
    });
    return () => {
      cancelled = true;
    };
  }, [apply]);

  const dirty = serialize(members) !== saved;

  function updateEmail(id: string, email: string) {
    setMembers((current) => current.map((member) => (member.id === id ? { ...member, email } : member)));
    setFeedback(null);
  }

  async function handleSave() {
    if (saving) return;
    if (members.some((member) => member.email.trim() && !EMAIL_PATTERN.test(member.email.trim()))) {
      setFeedback({ tone: "error", text: "Une adresse e-mail n’est pas valide. Vérifiez les lignes en rouge." });
      return;
    }
    setSaving(true);
    setFeedback(null);
    try {
      const result = await fetchJson<MembersResponse>(
        ENDPOINT,
        jsonInit("PUT", { members: members.map((member) => ({ id: member.id, email: member.email })) }),
      );
      if (!result.ok || !result.data) {
        setFeedback({ tone: "error", text: result.message || "L’enregistrement a échoué." });
        return;
      }
      apply(result.data.members);
      setFeedback({ tone: "success", text: result.message || "Les adresses du bureau ont été enregistrées." });
      onSaved?.();
    } finally {
      setSaving(false);
    }
  }

  return (
    <SectionCard
      eyebrow="Annuaire"
      title="Membres du bureau"
      description="Les membres du bureau reçoivent vos messages « Tout le monde », « Tout le bureau » ou « Un membre du bureau », même s’ils ne sont pas inscrits à une activité. Ces adresses restent privées : elles ne sont jamais affichées sur le site ni visibles des adhérents. Une personne à la fois adhérente et membre du bureau ne reçoit le message qu’une seule fois."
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
          {members.length === 0 ? (
            <p className="rounded-xl bg-slate-50 p-4 text-sm text-slate-700">
              Aucun membre du bureau n’est encore renseigné dans l’organigramme.
            </p>
          ) : (
            <ul className="space-y-3">
              {members.map((member) => {
                const invalid = Boolean(member.email.trim()) && !EMAIL_PATTERN.test(member.email.trim());
                return (
                  <li key={member.id} className="rounded-2xl border border-slate-200 bg-white p-4">
                    <p className="text-base font-extrabold text-slate-900">
                      {member.fullName.trim() || "Sans nom"}
                      {member.role.trim() ? (
                        <span className="ml-2 text-sm font-semibold text-slate-600">· {member.role}</span>
                      ) : null}
                    </p>
                    <label htmlFor={`bureau-${member.id}`} className="field-label mt-2">
                      Adresse e-mail
                    </label>
                    <input
                      id={`bureau-${member.id}`}
                      type="email"
                      inputMode="email"
                      value={member.email}
                      onChange={(event) => updateEmail(member.id, event.target.value)}
                      disabled={saving}
                      className={`field ${invalid ? "border-red-500" : ""}`}
                      aria-invalid={invalid}
                      autoComplete="off"
                      placeholder="prenom.nom@exemple.fr"
                      maxLength={200}
                    />
                    {invalid ? (
                      <p className="mt-1 text-sm font-semibold text-red-700">Adresse e-mail non valide.</p>
                    ) : !member.email.trim() ? (
                      <p className="mt-1 text-sm font-semibold text-amber-700">
                        Adresse à renseigner : cette personne ne recevra pas vos messages.
                      </p>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          )}

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => void handleSave()}
              disabled={saving || !dirty}
              className="btn btn-primary"
            >
              {saving ? "Enregistrement…" : "Enregistrer les adresses du bureau"}
            </button>
            {dirty && !saving ? (
              <span className="text-sm font-semibold text-amber-700">Modifications non enregistrées</span>
            ) : null}
          </div>

          <p className="text-sm text-slate-600">
            Pour ajouter ou retirer un membre du bureau, ou changer sa fonction, le président utilise{" "}
            <Link href="/espace/bureau/contenu?onglet=association" className="font-semibold text-brand-blue underline">
              Contenu du site › Association
            </Link>
            .
          </p>

          <div aria-live="polite">
            <StatusMessage feedback={feedback} />
          </div>
        </div>
      )}
    </SectionCard>
  );
}
