import type { Editor } from "@tiptap/core";
import { NodeSelection } from "@tiptap/pm/state";
import { useEffect, useMemo, useRef, useState } from "react";
import { type MissingText, type Problem, Refusal, get, post } from "./api";
import { focusInside, mark } from "./articleGestures";
import { toBlocks } from "./articleSchema";
import { ArticleText } from "./ArticleText";
import { ArticleTools } from "./articleWidgets";
import { type Article, type ArticleContent, type Tag, missingName, newArticle } from "./articles";
import { ConfirmBox, ElsewhereBox, LoadFailure } from "./boxes";
import { Dialog } from "./Dialog";
import { Area, Choices, EditorBar, Property, explainSaving, goToField } from "./editing";
import { PlusIcon } from "./icons";
import { ImagePicker } from "./ImagePicker";
import type { Image } from "./Media";
import { Preview } from "./Preview";
import { explain } from "./texts";
import { useAutosave } from "./useAutosave";

const LIST = "/articles";

type Box =
  | { kind: "missing"; fields: MissingText[] }
  | { kind: "publish" | "withdraw" | "delete" | "preview" }
  | { kind: "elsewhere"; changedAt: string | undefined }
  | { kind: "image"; then: (image: Image) => void };

interface ArticleEditorProps {
  /** Rien pour un nouvel article. */
  id: string | null;
  paused: boolean;
  navigate: (path: string, replace?: boolean) => void;
  onToast: (message: string) => void;
}

/** L'éditeur plein écran d'un article (A-04, U-10). Tout s'enregistre seul, et le site ne change qu'avec « Publier » ou « Mettre à jour ». */
export function ArticleEditor({ id, paused, navigate, onToast }: ArticleEditorProps) {
  const [article, setArticle] = useState<Article | null>(null);
  const [content, setContent] = useState<ArticleContent | null>(null);
  /** Change à chaque ouverture : le texte repart alors de ce que le serveur garde. */
  const [opening, setOpening] = useState(0);
  const [tags, setTags] = useState<Tag[]>([]);
  const [images, setImages] = useState<Image[]>([]);
  const [openBox, setBox] = useState<Box | null>(null);
  const [error, setError] = useState("");
  const editor = useRef<Editor | null>(null);
  // Ce que l'écran montre maintenant : un enregistrement prend toujours la dernière version.
  const current = useRef({ id, version: 0, force: false, content: null as ArticleContent | null });

  const { saving, savedAt, problem, changed, flush, forget } = useAutosave(async () => {
    const { id: known, version, force, content: draft } = current.current;
    // Le texte est dans l'éditeur. Il n'est relu qu'ici, pour ne pas ralentir la frappe.
    const written = editor.current ? toBlocks(editor.current.state.doc) : draft!.blocks;
    const saved = await post<Article>(known ? `/api/articles/${known}` : "/api/articles", { version, content: { ...draft, blocks: written }, force });
    received(saved);
    if (!known) {
      navigate(`${LIST}/${saved.id}`, true);
    }
  });

  /** Garde ce que le serveur répond, sans toucher au texte à l'écran. */
  const received = (saved: Article) => {
    Object.assign(current.current, { id: saved.id, version: saved.version, force: false });
    setArticle(saved);
  };
  const show = (opened: ArticleContent) => {
    current.current.content = opened;
    setContent(opened);
  };
  const load = async () => {
    try {
      const { id: known } = current.current;
      const [allTags, allImages, opened] = await Promise.all([
        get<Tag[]>("/api/tags"),
        get<Image[]>("/api/images"),
        known ? get<Article>(`/api/articles/${known}`) : null,
      ]);
      setTags(allTags);
      setImages(allImages);
      editor.current = null;
      if (opened) {
        received(opened);
      }
      show(opened?.content ?? newArticle());
      setOpening((count) => count + 1);
      setError("");
    } catch (failure) {
      setError(explain(failure instanceof Refusal ? failure.details : { problem: "SERVER" }));
    }
  };
  const started = useRef(false);
  useEffect(() => {
    if (!started.current) {
      started.current = true;
      void load();
    }
  });
  const title = content?.title.trim();
  useEffect(() => {
    document.title = `${title || "Nouvel article"} – Administration`;
  }, [title]);
  useEffect(() => {
    if (problem?.problem === "CHANGED_ELSEWHERE") {
      setBox({ kind: "elsewhere", changedAt: problem.changedAt });
    }
  }, [problem]);

  const update = (part: Partial<ArticleContent>) => {
    show({ ...current.current.content!, ...part });
    changed();
  };
  const close = () => setBox(null);
  const leave = async () => {
    if (await flush()) {
      navigate(LIST);
    }
  };
  /** Un refus du serveur, montré à la bonne place. */
  const refuse = ({ problem: reason, fields = [], changedAt }: Problem, elsewhere: (message: string) => void) => {
    if (reason === "INCOMPLETE") {
      setBox({ kind: "missing", fields });
    } else if (reason === "CHANGED_ELSEWHERE") {
      setBox({ kind: "elsewhere", changedAt });
    } else {
      elsewhere(explain({ problem: reason }));
    }
  };
  const publish = async () => {
    const wasOnline = article?.online;
    received(await post<Article>(`/api/articles/${current.current.id}/publish`, { version: current.current.version }));
    close();
    onToast(wasOnline ? "Le site est à jour." : "L’article est en ligne.");
  };
  /** Un article jamais écrit n'existe pas encore sur le serveur : il est créé, avec sa dernière phrase. */
  const save = async () => {
    if (!current.current.id) {
      changed();
    }
    return flush();
  };
  const askToPublish = async () => {
    if (!(await save())) {
      return;
    }
    const saved = await get<Article>(`/api/articles/${current.current.id}`).catch(() => null);
    if (!saved) {
      onToast(explain({ problem: "NETWORK" }));
    } else if (saved.missing.length) {
      setArticle(saved);
      setBox({ kind: "missing", fields: saved.missing });
    } else if (!saved.online) {
      setArticle(saved);
      setBox({ kind: "publish" });
    } else {
      await publish().catch((failure: unknown) => refuse(failure instanceof Refusal ? failure.details : { problem: "SERVER" }, onToast));
    }
  };
  const openPreview = async () => {
    if (await save()) {
      setBox({ kind: "preview" });
    }
  };
  /** Mène à ce qui manque. La description d'une image s'écrit dans Médias. */
  const goTo = async ({ field }: MissingText) => {
    close();
    const [, index, part] = field.split(".");
    const block = article?.content.blocks[Number(index)];
    if (field.endsWith("description")) {
      const undescribed = (picture: string | null) => images.some((image) => image.id === picture && !image.french.trim());
      const image = block?.kind === "PICTURES" ? block.pictures.find((picture) => undescribed(picture.image))?.image : current.current.content!.cover;
      if (await flush()) {
        navigate(`/medias#${image}`);
      }
      return;
    }
    if (part) {
      goToBlock(editor.current!, Number(index), part);
    } else if (field === "text") {
      editor.current!.chain().focus("start").scrollIntoView().run();
    } else {
      setTimeout(() => goToField(field));
    }
  };
  const tools = useMemo(() => ({ images, pickImage: (then: (image: Image) => void) => setBox({ kind: "image", then }), notify: onToast }), [images]);

  if (!content) {
    return error ? (
      <LoadFailure error={error} list="Articles" onRetry={() => void load()} onBack={() => navigate(LIST)} />
    ) : null;
  }

  const box = paused ? null : openBox;
  const online = article?.online ?? false;
  const cover = images.find((image) => image.id === content.cover)?.picture;
  const pickCover = () => setBox({ kind: "image", then: (image) => update({ cover: image.id }) });
  return (
    <ArticleTools value={tools}>
      <EditorBar from="Articles" onBack={() => void leave()} saving={saving} savedAt={savedAt} problem={explainSaving(problem)}>
        <button type="button" className="ad-action ad-vers-apercu" onClick={() => void openPreview()}>
          Aperçu
        </button>
        <button type="button" className="ad-bouton" onClick={() => void askToPublish()}>
          {online ? "Mettre à jour" : "Publier"}
        </button>
      </EditorBar>
      <main className="ad-document" id="contenu" tabIndex={-1}>
        <h1 className="lu">{title || "Nouvel article"}</h1>
        {cover ? (
          <figure className="ad-bandeau">
            <img src={cover.large} width={cover.width} height={cover.height} alt="" className={cover.width < cover.height * 0.8 ? "ad-haute" : undefined} />
            <button type="button" className="ad-bouton ad-bouton--clair" onClick={pickCover}>
              Changer
            </button>
          </figure>
        ) : (
          <button type="button" className="ad-bandeau ad-bandeau--vide" data-field="cover" onClick={pickCover}>
            <PlusIcon />
            Choisir l’image de couverture
          </button>
        )}
        {/* « Entrée » passe du titre à la phrase, puis au texte. */}
        <div
          onKeyDown={(event) => {
            const field = (event.target as HTMLElement).dataset.field;
            if (event.key === "Enter" && !event.nativeEvent.isComposing) {
              event.preventDefault();
              if (field === "title") {
                goToField("phrase");
              } else {
                editor.current?.commands.focus("start");
              }
            }
          }}
        >
          <Area
            className="ad-document-titre"
            field="title"
            label="Titre"
            placeholder="Titre"
            value={content.title}
            onChange={(written) => update({ title: written })}
          />
          <Area
            className="ad-document-phrase"
            field="phrase"
            label="Phrase de présentation"
            placeholder="Une phrase qui dit ce que le lecteur va comprendre"
            value={content.phrase}
            onChange={(phrase) => update({ phrase })}
          />
        </div>
        <div className="ad-proprietes">
          <Property name="Étiquettes" top>
            <Choices
              label="Étiquettes"
              field="tags"
              choices={tags.map((tag) => ({ value: tag.id, name: tag.name }))}
              chosen={content.tags}
              // L'ordre reste celui de la liste des réglages : la première étiquette donne son dessin.
              onChange={(chosen) => update({ tags: tags.map((tag) => tag.id).filter((tag) => chosen.includes(tag)) })}
            />
          </Property>
        </div>
        <ArticleText
          key={opening}
          blocks={content.blocks}
          onReady={(ready) => {
            editor.current = ready;
          }}
          onChange={changed}
        />
        {article && (
          <div className="ad-actions ad-fin">
            {online && (
              <button type="button" className="ad-action" onClick={() => setBox({ kind: "withdraw" })}>
                Retirer du site
              </button>
            )}
            <button type="button" className="ad-action" onClick={() => setBox({ kind: "delete" })}>
              Supprimer
            </button>
          </div>
        )}
      </main>
      {box?.kind === "image" && (
        <ImagePicker
          images={images}
          onAdded={(image) => setImages((all) => [image, ...all])}
          onPicked={(image) => {
            close();
            box.then(image);
          }}
          onClose={close}
        />
      )}
      {box?.kind === "missing" && (
        <Dialog title={box.fields.length > 1 ? `Il manque ${box.fields.length} éléments` : "Il manque un élément"} onClose={close}>
          <ul className="ad-liste">
            {box.fields.map((missing) => (
              <li key={missing.field}>
                <button type="button" className="ad-ligne" onClick={() => void goTo(missing)}>
                  <b>{missingName(missing.field, article?.content.blocks ?? [])}</b>
                  <small />
                </button>
              </li>
            ))}
          </ul>
        </Dialog>
      )}
      {box?.kind === "publish" && article && (
        <ConfirmBox title={"Publier cet article\u00a0?"} verb="Publier" action={publish} onRefused={refuse} onClose={close}>
          <p>
            {article.minutes}&nbsp;min de lecture, à l’adresse {siteName()}
            {article.addresses.french.slice(0, article.addresses.french.lastIndexOf("/") + 1)}
            <wbr />
            {article.addresses.french.slice(article.addresses.french.lastIndexOf("/") + 1)}.
          </p>
          <p>Cette adresse ne changera plus, même si vous changez son titre.</p>
        </ConfirmBox>
      )}
      {box?.kind === "withdraw" && (
        <ConfirmBox
          title={"Retirer cet article du site\u00a0?"}
          verb="Retirer"
          action={async () => {
            // Le texte en cours part d'abord : l'article redevient un brouillon avec sa dernière phrase.
            if (await flush()) {
              received(await post<Article>(`/api/articles/${current.current.id}/withdraw`));
              onToast("L’article n’est plus sur le site.");
            }
            close();
          }}
          onRefused={refuse}
          onClose={close}
        >
          <p>Il redevient un brouillon. Rien n’est perdu.</p>
        </ConfirmBox>
      )}
      {box?.kind === "delete" && (
        <ConfirmBox
          title={`Supprimer ${online ? "cet article" : "ce brouillon"}\u00a0?`}
          verb="Supprimer"
          focusOnCancel
          action={async () => {
            await post(`/api/articles/${current.current.id}/delete`);
            forget();
            navigate(LIST);
            onToast("Article supprimé.");
          }}
          onRefused={refuse}
          onClose={close}
        >
          <p>Cette suppression est définitive. Ses images restent dans les médias.</p>
        </ConfirmBox>
      )}
      {box?.kind === "elsewhere" && (
        <ElsewhereBox
          title="Cet article a changé ailleurs"
          sentence="Un autre appareil l’a modifié"
          reopen="Rouvrir l’article"
          changedAt={box.changedAt}
          onReopen={() => {
            forget();
            close();
            void load();
          }}
          onOverwrite={() => {
            current.current.force = true;
            close();
            changed();
            void flush();
          }}
        />
      )}
      {box?.kind === "preview" && article && (
        <Preview addressOf={(language) => `/${language}/apercu/articles/${article.id}`} startIn="fr" onClose={close} />
      )}
    </ArticleTools>
  );
}

/** Le nom du site, sans « https:// ». */
const siteName = () => new URL(document.documentElement.dataset.site!).host;

/** Ouvre l'élément auquel il manque quelque chose, et mène à son champ. */
function goToBlock(editor: Editor, index: number, part: string): void {
  const { doc } = editor.state;
  let at = 0;
  for (let i = 0; i < Math.min(index, doc.childCount - 1); i++) {
    at += doc.child(i).nodeSize;
  }
  editor.view.dispatch(editor.state.tr.setSelection(NodeSelection.create(doc, at)));
  if (part === "spoken") {
    mark(editor, { open: at });
  }
  // Les réglages s'affichent d'abord.
  setTimeout(() => {
    const block = editor.view.nodeDOM(at) as HTMLElement;
    const field = block.querySelector<HTMLElement>(part === "spoken" ? "[name=spoken]" : "[data-field=picture]");
    field?.scrollIntoView({ block: "center", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
    if (field) {
      field.focus({ preventScroll: true });
    } else {
      focusInside(editor, at);
    }
  }, 50);
}
