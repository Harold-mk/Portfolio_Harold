import { useEffect, useId, useRef, useState } from "react";
import { type MissingText, type Problem, Refusal, get, post, upload } from "./api";
import { ConfirmBox, ElsewhereBox, LoadFailure } from "./boxes";
import { Dialog } from "./Dialog";
import {
  AddButton,
  Area,
  Choices,
  EditorBar,
  Gestures,
  HighlightBubble,
  Property,
  TextProperty,
  TranslatedArea,
  TranslatedRichText,
  explainSaving,
  goToField,
  useActiveItem,
} from "./editing";
import { MonthInput } from "./fields";
import { PlusIcon } from "./icons";
import { ImagePicker } from "./ImagePicker";
import { type Image, useImagePicker } from "./Media";
import { percent } from "./parts";
import { Preview } from "./Preview";
import {
  type Category,
  type Language,
  type Project,
  type ProjectContent,
  type View,
  emptyMeasure,
  emptyStep,
  fieldName,
  newProject,
} from "./projects";
import { explain, explainFile } from "./texts";
import { useAutosave } from "./useAutosave";

const LIST = "/projets";
const HOME_PLACES = ["0", "1", "2", "3"].map((value) => ({ value, name: value === "0" ? "Non" : value }));
const MOST_MEASURES = 2;

type Box =
  | { kind: "missing"; fields: MissingText[] }
  | { kind: "publish" | "withdraw" | "delete" | "preview" }
  | { kind: "elsewhere"; changedAt: string | undefined }
  | { kind: "image"; view: boolean };

interface ProjectEditorProps {
  /** Rien pour un nouveau projet. */
  id: string | null;
  paused: boolean;
  navigate: (path: string, replace?: boolean) => void;
  onToast: (message: string) => void;
}

/** L'éditeur plein écran d'un projet (U-10). Tout s'enregistre seul, et le site ne change qu'avec « Publier » ou « Mettre à jour ». */
export function ProjectEditor({ id, paused, navigate, onToast }: ProjectEditorProps) {
  const [project, setProject] = useState<Project | null>(null);
  const [content, setContent] = useState<ProjectContent | null>(null);
  const [homePlace, setHomePlace] = useState(0);
  const [categories, setCategories] = useState<Category[]>([]);
  const [images, setImages] = useState<Image[]>([]);
  const [language, setLanguage] = useState<Language>("fr");
  const [openBox, setBox] = useState<Box | null>(null);
  const [error, setError] = useState("");
  // Ce que l'écran montre maintenant : un enregistrement prend toujours la dernière version.
  const current = useRef({ id, version: 0, force: false, content: null as ProjectContent | null, homePlace: 0 });

  const { saving, savedAt, problem, changed, flush, forget } = useAutosave(async () => {
    const { id: known, version, force, content: draft, homePlace: place } = current.current;
    const form = { version, content: draft, homePlace: place, force };
    const saved = await post<Project>(known ? `/api/projects/${known}` : "/api/projects", form);
    received(saved);
    if (!known) {
      navigate(`${LIST}/${saved.id}`, true);
    }
  });

  /** Garde ce que le serveur répond, sans toucher au texte à l'écran. */
  const received = (saved: Project) => {
    Object.assign(current.current, { id: saved.id, version: saved.version, force: false });
    setProject(saved);
  };
  const show = (opened: ProjectContent, place: number) => {
    Object.assign(current.current, { content: opened, homePlace: place });
    setContent(opened);
    setHomePlace(place);
  };
  const load = async () => {
    try {
      const { id: known } = current.current;
      const [allCategories, allImages, opened] = await Promise.all([
        get<Category[]>("/api/categories"),
        get<Image[]>("/api/images"),
        known ? get<Project>(`/api/projects/${known}`) : null,
      ]);
      setCategories(allCategories);
      setImages(allImages);
      if (opened) {
        received(opened);
        show(opened.content, opened.homePlace);
      } else {
        show(newProject(), 0);
      }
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
  const title = content?.title.fr.trim();
  useEffect(() => {
    document.title = `${title || "Nouveau projet"} – Administration`;
  }, [title]);
  useEffect(() => {
    if (problem?.problem === "CHANGED_ELSEWHERE") {
      setBox({ kind: "elsewhere", changedAt: problem.changedAt });
    }
  }, [problem]);

  const update = (part: Partial<ProjectContent>) => {
    show({ ...current.current.content!, ...part }, current.current.homePlace);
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
    const { project: published, leftHome } = await post<{ project: Project; leftHome: string | null }>(
      `/api/projects/${current.current.id}/publish`,
      { version: current.current.version },
    );
    const wasOnline = project?.online;
    received(published);
    close();
    const left = leftHome ? ` «\u00a0${leftHome}\u00a0» quitte l’accueil.` : "";
    onToast((wasOnline ? "Le site est à jour, en français et en anglais." : "Le projet est en ligne.") + left);
  };
  const askToPublish = async () => {
    // Un projet jamais écrit n'existe pas encore sur le serveur : il est créé, puis la liste de ce qui manque s'ouvre.
    if (!current.current.id) {
      changed();
    }
    if (!(await flush())) {
      return;
    }
    const saved = await get<Project>(`/api/projects/${current.current.id}`).catch(() => null);
    if (!saved) {
      onToast(explain({ problem: "NETWORK" }));
    } else if (saved.missing.length) {
      setBox({ kind: "missing", fields: saved.missing });
    } else if (!saved.online) {
      setProject(saved);
      setBox({ kind: "publish" });
    } else {
      await publish().catch((failure: unknown) => refuse(failure instanceof Refusal ? failure.details : { problem: "SERVER" }, onToast));
    }
  };
  const openPreview = async () => {
    if (!current.current.id) {
      changed();
    }
    // L'aperçu montre la dernière phrase écrite.
    if (await flush()) {
      setBox({ kind: "preview" });
    }
  };
  const goTo = async ({ field, language: missingIn }: MissingText) => {
    close();
    if (field === "image") {
      if (await flush()) {
        navigate(`/medias#${current.current.content!.image}`);
      }
      return;
    }
    setLanguage(missingIn === "ENGLISH" ? "en" : "fr");
    // Le champ de l'autre langue doit d'abord être à l'écran.
    setTimeout(() => goToField(field));
  };

  if (!content) {
    return error ? (
      <LoadFailure error={error} list="Projets" onRetry={() => void load()} onBack={() => navigate(LIST)} />
    ) : null;
  }

  const box = paused ? null : openBox;
  const online = project?.online ?? false;
  const what = online ? "ce projet" : "ce brouillon";
  return (
    <>
      <EditorBar
        from="Projets"
        onBack={() => void leave()}
        language={language}
        onLanguage={setLanguage}
        toTranslate={project?.missing.filter((missing) => missing.language === "ENGLISH").length ?? 0}
        saving={saving}
        savedAt={savedAt}
        problem={explainSaving(problem)}
      >
        <button type="button" className="ad-action ad-vers-apercu" onClick={() => void openPreview()}>
          Aperçu
        </button>
        <button type="button" className="ad-bouton" onClick={() => void askToPublish()}>
          {online ? "Mettre à jour" : "Publier"}
        </button>
      </EditorBar>
      <ProjectDocument
        content={content}
        language={language}
        homePlace={homePlace}
        categories={categories}
        images={images}
        onChange={update}
        onHomePlace={(place) => {
          show(current.current.content!, place);
          changed();
        }}
        onImage={(view) => setBox({ kind: "image", view })}
        onImageChanged={(image) => setImages((all) => all.map((other) => (other.id === image.id ? image : other)))}
      >
        {project && (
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
      </ProjectDocument>
      <HighlightBubble />
      {box?.kind === "image" && (
        <ImagePicker
          images={images}
          onAdded={(image) => setImages((all) => [image, ...all])}
          onPicked={(image) => {
            const view: View = { image: image.id, caption: { fr: "", en: "" }, description: { fr: image.french, en: image.inEnglish } };
            update(box.view ? { views: [...current.current.content!.views, view] } : { image: image.id });
            close();
          }}
          onClose={close}
        />
      )}
      {box?.kind === "missing" && (
        <Dialog title={box.fields.length > 1 ? `Il manque ${box.fields.length} éléments` : "Il manque un élément"} onClose={close}>
          <ul className="ad-liste">
            {box.fields.map((missing) => (
              <li key={missing.field + missing.language}>
                <button type="button" className="ad-ligne" onClick={() => void goTo(missing)}>
                  <b>{fieldName(missing.field)}</b>
                  <small>{missing.language === "ENGLISH" ? "Anglais" : ""}</small>
                </button>
              </li>
            ))}
          </ul>
        </Dialog>
      )}
      {box?.kind === "publish" && project && (
        <ConfirmBox title={"Publier ce projet\u00a0?"} verb="Publier" action={publish} onRefused={refuse} onClose={close}>
          <p>Voici ses deux adresses. Elles ne changeront plus, même si vous changez son titre.</p>
          <ul className="ad-adresses">
            {[project.addresses.french, project.addresses.english].map((address) => (
              <li key={address}>
                {siteName()}
                {address.slice(0, address.lastIndexOf("/") + 1)}
                <wbr />
                {address.slice(address.lastIndexOf("/") + 1)}
              </li>
            ))}
          </ul>
        </ConfirmBox>
      )}
      {box?.kind === "withdraw" && (
        <ConfirmBox
          title={"Retirer ce projet du site\u00a0?"}
          verb="Retirer"
          action={async () => {
            // Le texte en cours part d'abord : le projet redevient un brouillon avec sa dernière phrase.
            if (await flush()) {
              const withdrawn = await post<Project>(`/api/projects/${current.current.id}/withdraw`);
              received(withdrawn);
              show(current.current.content!, withdrawn.homePlace);
              onToast("Le projet n’est plus sur le site.");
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
          title={`Supprimer ${what}\u00a0?`}
          verb="Supprimer"
          focusOnCancel
          action={async () => {
            await post(`/api/projects/${current.current.id}/delete`);
            forget();
            navigate(LIST);
            onToast("Projet supprimé.");
          }}
          onRefused={refuse}
          onClose={close}
        >
          <p>Cette suppression est définitive. Ses images restent dans les médias.</p>
        </ConfirmBox>
      )}
      {box?.kind === "elsewhere" && (
        <ElsewhereBox
          title="Ce projet a changé ailleurs"
          sentence="Un autre appareil l’a modifié"
          reopen="Rouvrir le projet"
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
      {box?.kind === "preview" && project && (
        <Preview addressOf={(shown) => `/${shown}/apercu/projets/${project.id}`} startIn={language} onClose={close} />
      )}
    </>
  );
}

/** Le nom du site, sans « https:// ». */
const siteName = () => new URL(document.documentElement.dataset.site!).host;

interface ProjectDocumentProps {
  content: ProjectContent;
  language: Language;
  homePlace: number;
  categories: Category[];
  images: Image[];
  onChange: (part: Partial<ProjectContent>) => void;
  onHomePlace: (place: number) => void;
  /** Choisir l'image principale, ou une image de plus en bas de la page. */
  onImage: (view: boolean) => void;
  onImageChanged: (image: Image) => void;
  children: React.ReactNode;
}

/** La page du projet, écrite à sa place. */
function ProjectDocument(props: ProjectDocumentProps) {
  const { content, language, homePlace, categories, images, onChange, onHomePlace, onImage, onImageChanged, children } = props;
  const ids = useId();
  const activeItem = useActiveItem();
  /** L'étape où Harold vient de demander une formule, encore vide. */
  const [formulaAt, setFormulaAt] = useState<number | null>(null);
  const main = images.find(({ id }) => id === content.image);
  const picture = main && language === "en" && main.english ? main.english : main?.picture;
  const { steps, measures, views } = content;
  const hasFormula = formulaAt !== null || steps.some(({ formula }) => formula);
  const replace = <T,>(list: T[], index: number, part: Partial<T>) => list.map((item, i) => (i === index ? { ...item, ...part } : item));
  const both = { language };

  return (
    <main className="ad-document" id="contenu" tabIndex={-1}>
      <h1 className="lu">{content.title.fr.trim() || "Nouveau projet"}</h1>
      {picture ? (
        <figure className="ad-bandeau">
          <img
            src={picture.large}
            width={picture.width}
            height={picture.height}
            alt=""
            className={picture.width < picture.height * 0.8 ? "ad-haute" : undefined}
          />
          <button type="button" className="ad-bouton ad-bouton--clair" onClick={() => onImage(false)}>
            Changer
          </button>
        </figure>
      ) : (
        <button type="button" className="ad-bandeau ad-bandeau--vide" onClick={() => onImage(false)}>
          <PlusIcon />
          Choisir l’image principale
        </button>
      )}
      <TranslatedArea
        {...both}
        text={content.title}
        onChange={(title) => onChange({ title })}
        field="title"
        label="Titre"
        className="ad-document-titre"
        placeholder="Titre du projet"
      />
      <TranslatedArea
        {...both}
        text={content.phrase}
        onChange={(phrase) => onChange({ phrase })}
        field="phrase"
        label="Phrase de présentation"
        className="ad-document-phrase"
        placeholder="Une phrase, pour la grille des projets"
      />
      <div className="ad-proprietes">
        <Property name="Catégories" top>
          <Choices
            label="Catégories"
            field="categories"
            choices={categories.map(({ id, name }) => ({ value: id, name: name.fr }))}
            chosen={content.categories}
            // L'ordre reste celui de la liste des réglages : la première catégorie donne son dessin.
            onChange={(chosen) => onChange({ categories: categories.map(({ id }) => id).filter((id) => chosen.includes(id)) })}
          />
        </Property>
        <Property name="Mois" htmlFor={`${ids}-month`}>
          <MonthInput id={`${ids}-month`} className="ad-nue" field="month" value={content.month} onChange={(month) => onChange({ month })} />
        </Property>
        <TextProperty {...both} name="Durée" field="duration" placeholder="Facultatif" text={content.duration} onChange={(duration) => onChange({ duration })} />
        <TextProperty {...both} name="Rôle" field="role" placeholder="Facultatif" text={content.role} onChange={(role) => onChange({ role })} />
        <TextProperty {...both} name="Ma part" field="part" placeholder="Facultatif" text={content.part} onChange={(part) => onChange({ part })} />
        <Property name="Technologies" htmlFor={`${ids}-technologies`}>
          <Area
            id={`${ids}-technologies`}
            field="technologies"
            placeholder="Séparées par des virgules"
            value={content.technologies}
            onChange={(technologies) => onChange({ technologies })}
          />
        </Property>
        <Property name="Démo" htmlFor={`${ids}-demo`}>
          <Area id={`${ids}-demo`} field="demo" placeholder="Facultatif" value={content.demo} onChange={(demo) => onChange({ demo })} />
        </Property>
        <Property name="Code" htmlFor={`${ids}-code`}>
          <Area id={`${ids}-code`} field="code" placeholder="Facultatif" value={content.code} onChange={(code) => onChange({ code })} />
        </Property>
        <Property name="Sur l’accueil">
          <Choices
            label="Sur l’accueil"
            single
            choices={HOME_PLACES}
            chosen={[String(homePlace)]}
            onChange={([place]) => onHomePlace(Number(place))}
          />
        </Property>
      </div>
      <section>
        <h2>Le problème</h2>
        <TranslatedRichText
          {...both}
          text={content.problem}
          onChange={(problem) => onChange({ problem })}
          field="problem"
          label="Le problème"
          placeholder="Qui avait ce problème, et ce qui ne marchait pas."
        />
      </section>
      <section>
        <h2>La méthode</h2>
        <ol className="ad-etapes">
          {steps.map((step, i) => {
            const change = (part: Partial<typeof step>) => onChange({ steps: replace(steps, i, part) });
            return (
              <li key={i} {...activeItem(`step${i}`)}>
                <span className="ad-numero" aria-hidden="true">
                  {i + 1}
                </span>
                <div>
                  <TranslatedArea
                    {...both}
                    text={step.title}
                    onChange={(title) => change({ title })}
                    field={`steps.${i}.title`}
                    label={`Titre de l’étape ${i + 1}`}
                    className="ad-fort"
                    placeholder="Titre de l’étape"
                  />
                  <TranslatedArea
                    {...both}
                    text={step.text}
                    onChange={(text) => change({ text })}
                    field={`steps.${i}.text`}
                    label={`Texte de l’étape ${i + 1}`}
                    placeholder="Ce qui a été fait, et pourquoi."
                  />
                  {(step.formula || formulaAt === i) && (
                    <input
                      className="ad-nue ad-discret ad-manuscrit"
                      aria-label={`Formule à côté de l’étape ${i + 1}`}
                      placeholder="Formule"
                      data-field={`steps.${i}.formula`}
                      value={step.formula}
                      onFocus={() => setFormulaAt(i)}
                      onBlur={() => setFormulaAt(null)}
                      onChange={(event) => change({ formula: event.target.value })}
                    />
                  )}
                </div>
                <Gestures
                  list={steps}
                  index={i}
                  name={`l’étape ${i + 1}`}
                  onChange={(moved) => onChange({ steps: moved.length ? moved : [emptyStep()] })}
                >
                  {!hasFormula && (
                    <button
                      type="button"
                      aria-label={`Ajouter une formule à l’étape ${i + 1}`}
                      title="Ajouter une formule"
                      onClick={() => {
                        setFormulaAt(i);
                        setTimeout(() => goToField(`steps.${i}.formula`));
                      }}
                    >
                      <i>f</i>
                    </button>
                  )}
                </Gestures>
              </li>
            );
          })}
        </ol>
        <AddButton
          onClick={() => {
            onChange({ steps: [...steps, emptyStep()] });
            setTimeout(() => goToField(`steps.${steps.length}.title`));
          }}
        >
          Étape
        </AddButton>
      </section>
      <section>
        <h2>La solution</h2>
        <TranslatedRichText
          {...both}
          text={content.solution}
          onChange={(solution) => onChange({ solution })}
          field="solution"
          label="La solution"
          placeholder="Ce qui a été livré, et ce que cela change."
        />
        {measures.length > 0 && (
          <ul className="ad-chiffres">
            {measures.map((measure, i) => {
              const change = (part: Partial<typeof measure>) => onChange({ measures: replace(measures, i, part) });
              return (
                <li key={i} {...activeItem(`measure${i}`)}>
                  <TranslatedArea
                    {...both}
                    text={measure.value}
                    onChange={(value) => change({ value })}
                    field={`measures.${i}.value`}
                    label={`Chiffre ${i + 1}`}
                    className="ad-fort"
                    placeholder={"90\u00a0%"}
                  />
                  <TranslatedArea
                    {...both}
                    text={measure.label}
                    onChange={(label) => change({ label })}
                    field={`measures.${i}.label`}
                    label={`Ce que mesure le chiffre ${i + 1}`}
                    placeholder="Ce que ce chiffre mesure"
                  />
                  <Gestures fixed list={measures} index={i} name={`le chiffre ${i + 1}`} onChange={(left) => onChange({ measures: left })} />
                </li>
              );
            })}
          </ul>
        )}
        {measures.length < MOST_MEASURES && (
          <AddButton
            onClick={() => {
              onChange({ measures: [...measures, emptyMeasure()] });
              setTimeout(() => goToField(`measures.${measures.length}.value`));
            }}
          >
            Chiffre mesuré
          </AddButton>
        )}
      </section>
      <section>
        <h2>Images</h2>
        {views.length > 0 && (
          <ul className="ad-vues">
            {views.map((view, i) => {
              const image = images.find(({ id }) => id === view.image);
              const change = (part: Partial<View>) => onChange({ views: replace(views, i, part) });
              return (
                <li key={i} {...activeItem(`view${i}`)}>
                  <div>{image && <ViewImage image={image} language={language} onChanged={onImageChanged} />}</div>
                  <div>
                    <TextProperty {...both} name="Légende" field={`views.${i}.caption`} text={view.caption} onChange={(caption) => change({ caption })} />
                    <TextProperty
                      {...both}
                      name="Description"
                      field={`views.${i}.description`}
                      placeholder="Ce que montre l’image"
                      text={view.description}
                      onChange={(description) => change({ description })}
                    />
                  </div>
                  <Gestures list={views} index={i} name={`l’image ${i + 1}`} onChange={(moved) => onChange({ views: moved })} />
                </li>
              );
            })}
          </ul>
        )}
        <AddButton onClick={() => onImage(true)}>Image</AddButton>
      </section>
      {children}
    </main>
  );
}

/** Une image du projet. En anglais, sa version anglaise la remplace, ou s'ajoute ici. */
function ViewImage({ image, language, onChanged }: { image: Image; language: Language; onChanged: (image: Image) => void }) {
  const [share, setShare] = useState<number | null>(null);
  const [error, setError] = useState("");
  const picker = useImagePicker(async ([file]) => {
    setError("");
    setShare(0);
    try {
      onChanged(await upload<Image>(`/api/images/${image.id}/english`, file!, setShare));
    } catch (failure) {
      setError(explainFile(failure, file!.name));
    }
    setShare(null);
  });
  const { small, width, height } = language === "en" && image.english ? image.english : image.picture;
  return (
    <>
      <img src={small} width={width} height={height} alt="" />
      {language === "en" && !image.english && (
        <button type="button" className="ad-action ad-image-anglaise" aria-disabled={share !== null} onClick={() => share === null && picker.open()}>
          {share === null ? "Version anglaise" : share < 1 ? percent(share) : "Préparation"}
        </button>
      )}
      {error && (
        <p className="ad-erreur" role="alert">
          {error}
        </p>
      )}
      {picker.element}
    </>
  );
}
