import { type ChangeEvent, useCallback, useEffect, useRef, useState } from "react";
import { Refusal, get, post, upload } from "./api";
import { Dialog } from "./Dialog";
import { TextArea, valueOf } from "./fields";
import { CrossIcon, PlusIcon } from "./icons";
import { Buttons, CancelButton, Filters, Progress, Title, percent } from "./parts";
import { explain, explainFile, quoted, size } from "./texts";
import { useSubmit } from "./useSubmit";

export interface Picture {
  small: string;
  large: string;
  width: number;
  height: number;
}

export interface Image {
  id: string;
  name: string;
  weight: number;
  picture: Picture;
  english: Picture | null;
  french: string;
  inEnglish: string;
  /** Les contenus qui la montrent. */
  uses: string[];
}

const FORMATS = "image/jpeg,image/png,image/webp";
const HEAVIEST = 10 * 1024 * 1024;

type Filter = "ALL" | "UNDESCRIBED" | "UNUSED";
const FILTERS: Record<Filter, string> = { ALL: "Toutes", UNDESCRIBED: "Sans description", UNUSED: "Inutilisées" };
const NOTHING: Record<Filter, string> = {
  ALL: "Aucune image pour l’instant.",
  UNDESCRIBED: "Toutes les images ont leur description.",
  UNUSED: "Toutes les images servent.",
};

export const isDescribed = (image: Image) => Boolean(image.french && image.inEnglish);
const list = (names: string[]) => names.map(quoted).join(", ");

interface Sending {
  key: number;
  file: File;
  /** De 0 à 1. Rien tant que l'envoi attend son tour. */
  share: number | null;
  stop: AbortController;
}

interface RefusedFile {
  key: number;
  name: string;
  reason: string;
}

/** Envoie des images l'une après l'autre. Une image refusée n'arrête pas les suivantes. */
export function useImageUploads(onAdded: (image: Image) => void) {
  const [sending, setSending] = useState<Sending[]>([]);
  const [refused, setRefused] = useState<RefusedFile[]>([]);
  const queue = useRef<Sending[]>([]);
  const running = useRef(false);
  const lastKey = useRef(0);

  const refuse = (name: string, reason: string) => setRefused((all) => [...all, { key: ++lastKey.current, name, reason }]);
  const run = async () => {
    if (running.current) {
      return;
    }
    running.current = true;
    for (let next = queue.current.shift(); next; next = queue.current.shift()) {
      const { key, file, stop } = next;
      const show = (share: number) => setSending((all) => all.map((item) => (item.key === key ? { ...item, share } : item)));
      try {
        if (!stop.signal.aborted) {
          show(0);
          onAdded(await upload<Image>("/api/images", file, show, stop.signal));
        }
      } catch (error) {
        if (!stop.signal.aborted) {
          refuse(file.name, explainFile(error, file.name));
        }
      }
      setSending((all) => all.filter((item) => item.key !== key));
    }
    running.current = false;
  };
  const add = (files: File[]) => {
    const accepted: Sending[] = [];
    for (const file of files) {
      if (file.size > HEAVIEST) {
        refuse(file.name, explainFile(new Refusal({ problem: "TOO_HEAVY", count: file.size }), file.name));
      } else {
        accepted.push({ key: ++lastKey.current, file, share: null, stop: new AbortController() });
      }
    }
    queue.current.push(...accepted);
    setSending((all) => [...all, ...accepted]);
    void run();
  };
  const cancel = (item: Sending) => {
    item.stop.abort();
    queue.current = queue.current.filter((waiting) => waiting !== item);
    setSending((all) => all.filter(({ key }) => key !== item.key));
  };
  return { sending, refused, add, cancel, forget: () => setRefused([]) };
}

/** Le bouton qui ouvre les fichiers de l'appareil. */
export function useFilePicker(accept: string, onPicked: (files: File[]) => void, multiple = false) {
  const input = useRef<HTMLInputElement>(null);
  const picked = (event: ChangeEvent<HTMLInputElement>) => {
    const files = [...(event.target.files ?? [])];
    // Le même fichier peut être choisi deux fois de suite.
    event.target.value = "";
    if (files.length) {
      onPicked(files);
    }
  };
  return {
    open: () => input.current?.click(),
    element: <input type="file" hidden accept={accept} multiple={multiple} ref={input} onChange={picked} />,
  };
}

export const useImagePicker = (onPicked: (files: File[]) => void, multiple = false) => useFilePicker(FORMATS, onPicked, multiple);

function SendingTiles({ sending, onCancel }: { sending: Sending[]; onCancel: (item: Sending) => void }) {
  return sending.map((item) => (
    <li key={item.key}>
      <div className="ad-envoi">
        <button type="button" className="ad-stop" aria-label={`Annuler l’envoi de ${item.file.name}`} title="Annuler" onClick={() => onCancel(item)}>
          <CrossIcon />
        </button>
        <b>{item.file.name}</b>
        <small>{item.share === null ? "En attente" : item.share < 1 ? percent(item.share) : "Préparation"}</small>
        <Progress name={item.file.name} share={item.share ?? 0} />
      </div>
    </li>
  ));
}

function RefusedFiles({ refused, onForget }: { refused: RefusedFile[]; onForget: () => void }) {
  return (
    <section className="ad-refus" role="alert">
      <header>
        <h2>{refused.length === 1 ? "Un fichier refusé" : `${refused.length} fichiers refusés`}</h2>
        <button type="button" className="ad-action" onClick={onForget}>
          Effacer
        </button>
      </header>
      <ul>
        {refused.map(({ key, name, reason }) => (
          <li key={key}>
            <b>{name}</b>
            <span>{reason}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Vrai pendant qu'un fichier passe au-dessus de la page. */
function useDrop(onDropped: (files: File[]) => void): boolean {
  const [over, setOver] = useState(false);
  const drop = useRef(onDropped);
  drop.current = onDropped;
  useEffect(() => {
    // Le navigateur signale l'entrée dans chaque élément traversé : seul le compte dit si le fichier est encore là.
    let inside = 0;
    const withFiles = (event: DragEvent) => event.dataTransfer?.types.includes("Files") ?? false;
    const enter = (event: DragEvent) => {
      if (withFiles(event)) {
        inside++;
        setOver(true);
      }
    };
    const leave = () => {
      inside = Math.max(0, inside - 1);
      if (inside === 0) {
        setOver(false);
      }
    };
    // Sans ces deux arrêts, le navigateur ouvrirait l'image à la place de la page.
    const allow = (event: DragEvent) => withFiles(event) && event.preventDefault();
    const receive = (event: DragEvent) => {
      if (withFiles(event)) {
        event.preventDefault();
        inside = 0;
        setOver(false);
        drop.current([...(event.dataTransfer?.files ?? [])]);
      }
    };
    addEventListener("dragenter", enter);
    addEventListener("dragleave", leave);
    addEventListener("dragover", allow);
    addEventListener("drop", receive);
    return () => {
      removeEventListener("dragenter", enter);
      removeEventListener("dragleave", leave);
      removeEventListener("dragover", allow);
      removeEventListener("drop", receive);
    };
  }, []);
  return over;
}

interface MediaProps {
  paused: boolean;
  onToast: (message: string) => void;
}

type Box = { kind: "image" | "replace" | "used" | "delete"; id: string };

/** Médias (A-05, U-11). */
export function Media({ paused, onToast }: MediaProps) {
  const [images, setImages] = useState<Image[] | null>(null);
  const [error, setError] = useState("");
  const [filter, setFilter] = useState<Filter>("ALL");
  // L'éditeur d'un projet mène ici quand la description de son image manque.
  const [openBox, setBox] = useState<Box | null>(() => (location.hash.length > 1 ? { kind: "image", id: location.hash.slice(1) } : null));
  useEffect(() => {
    if (location.hash) {
      history.replaceState(null, "", location.pathname);
    }
  }, []);
  const refresh = useCallback(async () => {
    try {
      setImages(await get<Image[]>("/api/images"));
      setError("");
    } catch {
      setError(explain({ problem: "NETWORK" }));
    }
  }, []);
  useEffect(() => void refresh(), [refresh]);
  const { sending, refused, add, cancel, forget } = useImageUploads((image) => setImages((all) => [image, ...(all ?? [])]));
  const picker = useImagePicker(add, true);
  const over = useDrop(add);

  const change = (image: Image) => setImages((all) => (all ?? []).map((other) => (other.id === image.id ? image : other)));
  const box = paused ? null : openBox;
  const image = images?.find(({ id }) => id === box?.id);
  const shown = (images ?? []).filter((candidate) =>
    filter === "UNDESCRIBED" ? !isDescribed(candidate) : filter === "UNUSED" ? candidate.uses.length === 0 : true,
  );
  const close = () => setBox(null);

  return (
    <>
      <Title name="Médias">
        <button type="button" className="ad-bouton" onClick={picker.open}>
          <PlusIcon />
          Ajouter
        </button>
      </Title>
      {error && (
        <p className="ad-erreur" role="alert">
          {error}
        </p>
      )}
      {images && (
        <>
          {images.length > 0 && <Filters label="Filtrer les médias" choices={FILTERS} value={filter} onChange={setFilter} />}
          {refused.length > 0 && <RefusedFiles refused={refused} onForget={forget} />}
          {shown.length + sending.length > 0 ? (
            <ul className="ad-images">
              <SendingTiles sending={sending} onCancel={cancel} />
              {shown.map((candidate) => (
                <li key={candidate.id}>
                  <button
                    type="button"
                    aria-label={candidate.name + (isDescribed(candidate) ? "" : ", description à écrire")}
                    onClick={() => setBox({ kind: "image", id: candidate.id })}
                  >
                    <img src={candidate.picture.small} width={candidate.picture.width} height={candidate.picture.height} alt="" loading="lazy" />
                    {!isDescribed(candidate) && <span className="ad-point" aria-hidden="true" />}
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="ad-vide">{NOTHING[images.length ? filter : "ALL"]}</p>
          )}
          <p className="ad-discret ad-pied-liste">JPG, PNG ou WebP, 10&nbsp;Mo au plus. Vous pouvez aussi déposer vos images sur cette page.</p>
        </>
      )}
      {picker.element}
      {over && <div className="ad-cible">Déposez vos images ici</div>}
      {box?.kind === "image" && image && (
        <ImageBox
          image={image}
          onChanged={change}
          onReplace={() => setBox({ kind: "replace", id: image.id })}
          onDelete={() => setBox({ kind: image.uses.length ? "used" : "delete", id: image.id })}
          onSaved={() => {
            close();
            onToast("Enregistré.");
          }}
          onClose={close}
        />
      )}
      {box?.kind === "replace" && image && (
        <ReplaceBox
          image={image}
          onReplaced={(replaced) => {
            change(replaced);
            setBox({ kind: "image", id: replaced.id });
            onToast("Image remplacée.");
          }}
          onClose={() => setBox({ kind: "image", id: image.id })}
        />
      )}
      {box?.kind === "used" && image && (
        <Dialog title="Cette image est utilisée" onClose={close}>
          <p>Elle apparaît dans {list(image.uses)}. Remplacez-la là-bas, puis revenez la supprimer.</p>
          <div className="ad-actions">
            <button type="button" className="ad-bouton" onClick={close}>
              J’ai compris
            </button>
          </div>
        </Dialog>
      )}
      {box?.kind === "delete" && image && (
        <DeleteBox
          image={image}
          onDeleted={() => {
            close();
            setImages((all) => (all ?? []).filter(({ id }) => id !== image.id));
            onToast("Image supprimée.");
          }}
          onUsed={async () => {
            await refresh();
            setBox({ kind: "used", id: image.id });
          }}
          onClose={close}
        />
      )}
    </>
  );
}

interface ImageBoxProps {
  image: Image;
  onChanged: (image: Image) => void;
  onReplace: () => void;
  onDelete: () => void;
  onSaved: () => void;
  onClose: () => void;
}

function ImageBox({ image, onChanged, onReplace, onDelete, onSaved, onClose }: ImageBoxProps) {
  const [english, setEnglish] = useState(false);
  const [share, setShare] = useState<number | null>(null);
  const [error, setError] = useState("");
  const { submit, busy } = useSubmit(
    async (form) => {
      onChanged(await post<Image>(`/api/images/${image.id}/description`, { french: valueOf(form, "french"), english: valueOf(form, "english") }));
      onSaved();
    },
    (problem) => setError(explain(problem)),
  );
  const picker = useImagePicker(async ([file]) => {
    setError("");
    setShare(0);
    try {
      onChanged(await upload<Image>(`/api/images/${image.id}/english`, file!, setShare));
      setEnglish(true);
    } catch (failure) {
      setError(explainFile(failure, file!.name));
    }
    setShare(null);
  });
  const removeEnglish = async () => {
    try {
      onChanged(await post<Image>(`/api/images/${image.id}/english/remove`));
      setEnglish(false);
    } catch {
      setError(explain({ problem: "NETWORK" }));
    }
  };
  const picture = english && image.english ? image.english : image.picture;
  return (
    <Dialog title={image.name} hiddenTitle large onClose={onClose}>
      <img
        className="ad-grande-image"
        src={picture.large}
        width={picture.width}
        height={picture.height}
        alt={english ? image.inEnglish : image.french}
      />
      <p className="ad-discret ad-sous-image">
        {english ? "Version anglaise" : image.name}, {english ? `${picture.width} × ${picture.height}` : size(image.weight)}.{" "}
        {image.uses.length ? `Dans ${list(image.uses)}.` : "Inutilisée."}
      </p>
      <form noValidate onSubmit={submit}>
        <TextArea label="Ce que montre l’image" name="french" defaultValue={image.french} missing={!image.french} />
        <TextArea label="In English" name="english" lang="en" defaultValue={image.inEnglish} missing={!image.inEnglish} />
        {share !== null && (
          <div className="ad-suivi" role="status">
            <span>
              Version anglaise <small>{share < 1 ? percent(share) : "Préparation"}</small>
            </span>
            <Progress name="Version anglaise" share={share} />
          </div>
        )}
        {error && (
          <p className="ad-erreur" role="alert">
            {error}
          </p>
        )}
        <div className="ad-actions">
          <button className="ad-bouton" aria-disabled={busy}>
            Enregistrer
          </button>
          {english ? (
            <>
              <button type="button" className="ad-action" onClick={() => setEnglish(false)}>
                Version française
              </button>
              <button type="button" className="ad-action" onClick={picker.open}>
                Remplacer
              </button>
              <button type="button" className="ad-action ad-a-droite" onClick={removeEnglish}>
                Retirer cette version
              </button>
            </>
          ) : (
            <>
              <button type="button" className="ad-action" onClick={onReplace}>
                Remplacer
              </button>
              <button type="button" className="ad-action" onClick={image.english ? () => setEnglish(true) : picker.open}>
                {image.english ? "Version anglaise" : "Ajouter une version anglaise"}
              </button>
              <button type="button" className="ad-action ad-a-droite" onClick={onDelete}>
                Supprimer
              </button>
            </>
          )}
        </div>
      </form>
      {picker.element}
    </Dialog>
  );
}

function ReplaceBox({ image, onReplaced, onClose }: { image: Image; onReplaced: (image: Image) => void; onClose: () => void }) {
  const [share, setShare] = useState<number | null>(null);
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const picker = useImagePicker(async ([file]) => {
    setError("");
    setName(file!.name);
    setShare(0);
    try {
      onReplaced(await upload<Image>(`/api/images/${image.id}/file`, file!, setShare));
    } catch (failure) {
      setError(explainFile(failure, file!.name));
      setShare(null);
    }
  });
  return (
    <Dialog title={"Remplacer cette image\u00a0?"} onClose={onClose}>
      <p>
        {image.uses.length
          ? `Elle change partout, y compris sur le site, dans ${list(image.uses)}. Relisez ensuite sa description.`
          : "Elle change aussitôt. Relisez ensuite sa description."}
      </p>
      {share !== null && (
        <div className="ad-suivi" role="status">
          <span>
            {name} <small>{share < 1 ? percent(share) : "Préparation"}</small>
          </span>
          <Progress name={name} share={share} />
        </div>
      )}
      {error && (
        <p className="ad-erreur" role="alert">
          {error}
        </p>
      )}
      {picker.element}
      {share === null && (
        <div className="ad-actions">
          <button type="button" className="ad-bouton" onClick={picker.open}>
            Choisir un fichier
          </button>
          <CancelButton onClose={onClose} />
        </div>
      )}
    </Dialog>
  );
}

function DeleteBox({ image, onDeleted, onUsed, onClose }: { image: Image; onDeleted: () => void; onUsed: () => void; onClose: () => void }) {
  const [error, setError] = useState("");
  const { submit, busy } = useSubmit(
    async () => {
      await post(`/api/images/${image.id}/delete`);
      onDeleted();
    },
    (problem) => (problem.problem === "USED" ? onUsed() : setError(explain(problem))),
  );
  return (
    <Dialog title={"Supprimer cette image\u00a0?"} focusOnCancel onClose={onClose}>
      <p>La suppression est définitive.</p>
      <form noValidate onSubmit={submit}>
        {error && (
          <p className="ad-erreur" role="alert">
            {error}
          </p>
        )}
        <Buttons verb="Supprimer" busy={busy} onClose={onClose} />
      </form>
    </Dialog>
  );
}
