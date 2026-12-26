import { useRef, useState } from "react";
import { post } from "./api";
import { ListBox, type NamedLine } from "./ListBox";
import { type Text, emptyText } from "./projects";

export interface Subject {
  id: string | null;
  name: Text;
  /** « Autre » : il demande une précision, ne se supprime pas et reste le dernier. */
  other: boolean;
}

interface Line extends NamedLine {
  other: boolean;
}

const FEWEST = 3;
const MOST = 6;
const IN_WORDS = ["sept", "huit", "neuf", "dix"];

interface SubjectsBoxProps {
  subjects: Subject[];
  onSaved: (subjects: Subject[]) => void;
  onClose: () => void;
}

/** R-02 : les objets du formulaire de contact, dans les deux langues et dans leur ordre. */
export function SubjectsBox({ subjects, onSaved, onClose }: SubjectsBoxProps) {
  const [lines, setLines] = useState<Line[]>(subjects);
  const list = useRef<HTMLUListElement>(null);
  return (
    <ListBox
      title="Objets du formulaire"
      lines={lines}
      onLines={setLines}
      newLine={() => ({ id: null, name: emptyText(), other: false })}
      staysLast={({ other }) => other}
      keeps={() => ""}
      refuses={({ length }) => {
        if (length < FEWEST) {
          return "Gardez trois objets au moins, «\u00a0Autre\u00a0» compris.";
        }
        return length > MOST ? `Gardez six objets au plus, «\u00a0Autre\u00a0» compris. Il y en a ${IN_WORDS[length - MOST - 1] ?? length}.` : "";
      }}
      save={async (written) => onSaved(await post<Subject[]>("/api/message-subjects", { subjects: written }))}
      list={list}
      onClose={onClose}
    />
  );
}
