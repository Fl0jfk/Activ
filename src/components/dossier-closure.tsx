"use client";

import { useState } from "react";
import { ConfirmDialog } from "@/components/bureau-ui";
import type { RegistrationApplication } from "@/lib/club-data";
import type { ApplicationUpdatePayload } from "@/lib/club-mutations";

const MAX_REASON_LENGTH = 500;

/** Motif d’un dossier refusé ou désinscrit : consultable et modifiable à tout moment par le bureau. */
export function ClosureReasonSection({
  application,
  disabled,
  onUpdate,
}: {
  application: RegistrationApplication;
  disabled: boolean;
  onUpdate: (payload: ApplicationUpdatePayload, successMessage: string) => Promise<boolean>;
}) {
  const rejected = application.status === "rejected";
  const saved = (rejected ? application.rejectionReason : application.cancellationReason) ?? "";
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(saved);
  const [saving, setSaving] = useState(false);

  async function save() {
    setSaving(true);
    try {
      const done = await onUpdate(
        { closureReason: draft.trim() },
        draft.trim() ? "Motif enregistré." : "Motif retiré.",
      );
      if (done) setEditing(false);
    } finally {
      setSaving(false);
    }
  }

  const label = rejected ? "Motif du refus" : "Motif de la désinscription";

  if (!editing) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm">
        <p className="text-slate-800">
          <strong>{label} :</strong> {saved.trim() || <span className="text-slate-500">non renseigné</span>}
        </p>
        <button
          type="button"
          disabled={disabled}
          onClick={() => {
            setDraft(saved);
            setEditing(true);
          }}
          className="btn btn-outline btn-sm mt-2"
        >
          {saved.trim() ? "Modifier le motif" : "Ajouter un motif"}
        </button>
      </div>
    );
  }

  return (
    <div className="rounded-2xl border border-slate-200 bg-white px-4 py-3">
      <label className="field-label">
        {label}
        <textarea
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          disabled={disabled || saving}
          maxLength={MAX_REASON_LENGTH}
          rows={3}
          className="field"
        />
      </label>
      <p className="mt-1 text-sm text-slate-600">
        Ce motif est réservé au bureau
        {rejected ? " : il ne renvoie pas d’e-mail à l’adhérent." : "."}
      </p>
      <div className="mt-2 flex flex-wrap gap-2">
        <button
          type="button"
          disabled={disabled || saving || draft.trim() === saved.trim()}
          onClick={() => void save()}
          className="btn btn-primary btn-sm"
        >
          {saving ? "Enregistrement…" : "Enregistrer le motif"}
        </button>
        <button
          type="button"
          disabled={saving}
          onClick={() => setEditing(false)}
          className="btn btn-ghost btn-sm"
        >
          Annuler
        </button>
      </div>
    </div>
  );
}

/** Suppression définitive d’un dossier (ex. dossier de test), avec confirmation explicite. */
export function DeleteDossierControl({
  application,
  disabled,
  onDelete,
}: {
  application: RegistrationApplication;
  disabled: boolean;
  onDelete: () => Promise<boolean>;
}) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const name = application.fullName || application.email || "ce dossier";

  async function confirmDelete() {
    setBusy(true);
    try {
      const done = await onDelete();
      if (done) setOpen(false);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="border-t border-slate-200 pt-3">
      <button
        type="button"
        disabled={disabled}
        onClick={() => setOpen(true)}
        className="text-sm font-semibold text-slate-500 underline hover:text-rose-700 disabled:opacity-50"
      >
        Supprimer définitivement ce dossier
      </button>
      <ConfirmDialog
        open={open}
        title="Supprimer définitivement ce dossier ?"
        message={
          <>
            <p>
              Le dossier de {name} disparaîtra de toutes les listes
              {application.clerkUserId ? " et son compte de connexion sera supprimé" : ""}.
            </p>
            <p className="mt-2 font-semibold text-rose-700">
              Cette action est irréversible. Pour un simple refus ou une désinscription, gardez plutôt le dossier.
            </p>
            {application.paymentStatus === "paid" ? (
              <p className="mt-2 font-semibold">
                Un paiement est enregistré sur ce dossier : seul le président peut le supprimer.
              </p>
            ) : null}
          </>
        }
        confirmLabel="Supprimer définitivement"
        tone="danger"
        busy={busy}
        onConfirm={() => void confirmDelete()}
        onCancel={() => setOpen(false)}
      />
    </div>
  );
}
