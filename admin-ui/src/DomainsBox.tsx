import { useRef, useState } from "react";
import { post } from "./api";
import { ListBox, type NamedLine } from "./ListBox";
import type { Domain } from "./career";
import { emptyText } from "./projects";
import { quoted } from "./texts";

interface DomainsBoxProps {
  domains: Domain[];
  onSaved: (domains: Domain[]) => void;
  onClose: () => void;
}

/** Les domaines de compétences, dans l'ordre du site. Un domaine qui contient une compétence ne se supprime pas. */
export function DomainsBox({ domains, onSaved, onClose }: DomainsBoxProps) {
  const [lines, setLines] = useState<NamedLine[]>(domains.map(({ id, name }) => ({ id, name })));
  const list = useRef<HTMLUListElement>(null);
  /** Le nom enregistré : celui de la ligne a pu changer. */
  const refusal = (name: string, count: number) =>
    `${quoted(name)} contient encore ${count} compétence${count > 1 ? "s. Déplacez-les" : ". Déplacez-la"} d’abord.`;
  return (
    <ListBox
      title="Domaines de compétences"
      lines={lines}
      onLines={setLines}
      newLine={() => ({ id: null, name: emptyText() })}
      keeps={({ id }) => {
        const domain = domains.find((candidate) => candidate.id === id);
        return domain?.skills.length ? refusal(domain.name.fr, domain.skills.length) : "";
      }}
      save={async (written) => onSaved(await post<Domain[]>("/api/domains", { domains: written }))}
      // Une compétence ajoutée depuis un autre appareil : le serveur la voit, pas cet écran.
      explainRefusal={({ problem, uses = [] }) =>
        problem === "DOMAIN_IN_USE" ? refusal(domains.find(({ id }) => !lines.some((line) => line.id === id))?.name.fr ?? "", uses.length) : undefined
      }
      list={list}
      onClose={onClose}
    />
  );
}
