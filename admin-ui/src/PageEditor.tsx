import { useEffect, useRef, useState } from "react";
import { Refusal, get, post } from "./api";
import { ElsewhereBox, LoadFailure } from "./boxes";
import { Choices, EditorBar, HighlightBubble, Property, TextProperty, TranslatedRichText, explainSaving, goToField } from "./editing";
import { Preview } from "./Preview";
import { PAGES, type Page, type PageContent, type PageId } from "./pages";
import { type Language, type Text, emptyText } from "./projects";
import { MISSING, explain, quoted } from "./texts";
import { useAutosave } from "./useAutosave";

const LIST = "/pages";
const SEARCH = [
  { value: "SHOWN", name: "Affichée" },
  { value: "HIDDEN", name: "Masquée" },
];

interface PageEditorProps {
  id: PageId;
  paused: boolean;
  navigate: (path: string) => void;
  onToast: (message: string) => void;
}

/** L'éditeur des textes d'une page. Tout s'enregistre seul, et le site ne change qu'avec « Mettre à jour » (R-19). */
export function PageEditor({ id, paused, navigate, onToast }: PageEditorProps) {
  const { name, groups, built } = PAGES[id];
  const address = `/api/pages/${id}`;
  const [page, setPage] = useState<Page | null>(null);
  const [content, setContent] = useState<PageContent | null>(null);
  const [language, setLanguage] = useState<Language>("fr");
  /** L'heure de la version d'un autre appareil, quand il en existe une. */
  const [elsewhere, setElsewhere] = useState<{ changedAt: string | undefined } | null>(null);
  const [error, setError] = useState("");
  const [isPreviewed, setIsPreviewed] = useState(false);
  // Ce que l'écran montre maintenant : un enregistrement prend toujours la dernière version.
  const current = useRef({ version: 0, force: false, content: null as PageContent | null });

  const { saving, savedAt, problem, changed, flush, forget } = useAutosave(async () => {
    const { version, force, content: draft } = current.current;
    received(await post<Page>(address, { version, content: draft, force }));
  });

  /** Garde ce que le serveur répond, sans toucher au texte à l'écran. */
  const received = (saved: Page) => {
    Object.assign(current.current, { version: saved.version, force: false });
    setPage(saved);
  };
  const show = (shown: PageContent) => {
    current.current.content = shown;
    setContent(shown);
  };
  const load = async () => {
    try {
      const opened = await get<Page>(address);
      received(opened);
      show(opened.content);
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
  useEffect(() => {
    document.title = `${name} – Administration`;
  }, [name]);
  useEffect(() => {
    if (problem?.problem === "CHANGED_ELSEWHERE") {
      setElsewhere({ changedAt: problem.changedAt });
    }
  }, [problem]);

  const update = (part: Partial<PageContent>) => {
    show({ ...current.current.content!, ...part });
    changed();
  };
  const write = (field: string, text: Text) => update({ texts: { ...current.current.content!.texts, [field]: text } });
  const leave = async () => {
    if (await flush()) {
      navigate(LIST);
    }
  };
  const openPreview = async () => {
    // L'aperçu montre la dernière phrase écrite.
    if (await flush()) {
      setIsPreviewed(true);
    }
  };
  const publish = async () => {
    if (!(await flush())) {
      return;
    }
    try {
      received(await post<Page>(`${address}/publish`, { version: current.current.version }));
      onToast("Le site est à jour.");
    } catch (failure) {
      const { problem: reason, fields = [], changedAt, uses } = failure instanceof Refusal ? failure.details : { problem: "SERVER" };
      const missing = fields[0];
      if (missing) {
        setLanguage(missing.language === "ENGLISH" ? "en" : "fr");
        // Le champ de l'autre langue doit d'abord être à l'écran.
        setTimeout(() => goToField(missing.field));
        onToast(missing.language === "ENGLISH" ? MISSING.ENGLISH : "Ce texte est encore vide.");
      } else if (reason === "SAME_DESCRIPTION") {
        goToField("google.description");
        onToast(`La page ${quoted(uses?.[0] ?? "")} a déjà cette description. Écrivez-en une autre.`);
      } else if (reason === "CHANGED_ELSEWHERE") {
        setElsewhere({ changedAt });
      } else {
        onToast(explain({ problem: reason }));
      }
    }
  };

  if (!content) {
    return error ? <LoadFailure error={error} list="Pages" onRetry={() => void load()} onBack={() => navigate(LIST)} /> : null;
  }
  return (
    <>
      <EditorBar
        from="Pages"
        onBack={() => void leave()}
        language={language}
        onLanguage={setLanguage}
        toTranslate={page?.missing.filter((missing) => missing.language === "ENGLISH").length ?? 0}
        saving={saving}
        savedAt={savedAt}
        problem={explainSaving(problem)}
      >
        {built && (
          <button type="button" className="ad-action ad-vers-apercu" onClick={() => void openPreview()}>
            Aperçu
          </button>
        )}
        <button type="button" className="ad-bouton" onClick={() => void publish()}>
          Mettre à jour
        </button>
      </EditorBar>
      <main className="ad-document" id="contenu" tabIndex={-1}>
        <h1 className="ad-document-titre">{name}</h1>
        {groups.map((group) => (
          <section key={group.name}>
            <h2>{group.name}</h2>
            {group.search && (
              <Property name="Sur le site">
                <Choices
                  label="Sur le site"
                  single
                  choices={SEARCH}
                  chosen={[content.searchShown ? "SHOWN" : "HIDDEN"]}
                  onChange={([choice]) => {
                    update({ searchShown: choice === "SHOWN" });
                    if (choice === "HIDDEN") {
                      onToast(`La note ${quoted("ici, votre entreprise\u00a0?")} sera masquée aussi.`);
                    }
                  }}
                />
              </Property>
            )}
            {group.fields.map(({ name: field, label, long, emphasis, placeholder }) => {
              const shared = { field, text: content.texts[field] ?? emptyText(), language, onChange: (text: Text) => write(field, text) };
              return emphasis ? (
                <Property key={field} name={label}>
                  <TranslatedRichText {...shared} label={label} emphasis={emphasis} single />
                </Property>
              ) : (
                <TextProperty key={field} name={label} {...shared} {...(long ? { long } : {})} {...(placeholder ? { placeholder } : {})} />
              );
            })}
          </section>
        ))}
      </main>
      <HighlightBubble />
      {isPreviewed && <Preview addressOf={(shown) => `/${shown}/apercu/pages/${id}`} startIn={language} onClose={() => setIsPreviewed(false)} />}
      {elsewhere && !paused && (
        <ElsewhereBox
          title="Cette page a changé ailleurs"
          sentence="Un autre appareil l’a modifiée"
          reopen="Rouvrir la page"
          changedAt={elsewhere.changedAt}
          onReopen={() => {
            forget();
            setElsewhere(null);
            void load();
          }}
          onOverwrite={() => {
            current.current.force = true;
            setElsewhere(null);
            changed();
            void flush();
          }}
        />
      )}
    </>
  );
}
