import { useRef, useState } from "react";
import { post } from "./api";
import { Dialog } from "./Dialog";
import { TextField } from "./fields";
import { Buttons } from "./parts";
import { explain } from "./texts";
import { useSubmit } from "./useSubmit";

/** Les coordonnées du pied de page. Une coordonnée vide n'apparaît pas sur le site. */
export interface Contact {
  email: string;
  linkedin: string;
  github: string;
}

export const CONTACTS: Record<keyof Contact, string> = { email: "E-mail affiché", linkedin: "LinkedIn", github: "GitHub" };

interface ContactBoxProps {
  field: keyof Contact;
  value: string;
  onSaved: (contact: Contact) => void;
  onClose: () => void;
}

export function ContactBox({ field, value, onSaved, onClose }: ContactBoxProps) {
  const [address, setAddress] = useState(value);
  const [error, setError] = useState("");
  const form = useRef<HTMLFormElement>(null);
  const { submit, busy } = useSubmit(
    async () => onSaved(await post<Contact>("/api/contact", { [field]: address })),
    (problem) => {
      setError(explain(problem));
      form.current?.querySelector("input")?.focus();
    },
  );
  return (
    <Dialog title={CONTACTS[field]} onClose={onClose}>
      <form noValidate onSubmit={submit} ref={form}>
        <TextField
          label="Adresse"
          name="address"
          type={field === "email" ? "email" : "url"}
          {...(field === "email" ? {} : { placeholder: "https://" })}
          value={address}
          error={error}
          onChange={(typed) => {
            setError("");
            setAddress(typed);
          }}
        />
        <Buttons verb="Enregistrer" busy={busy} onClose={onClose} />
      </form>
    </Dialog>
  );
}
