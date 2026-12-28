import { type NodeViewProps, NodeViewWrapper, ReactNodeViewRenderer } from "@tiptap/react";
import { type ClipboardEvent, type ReactNode, type RefObject, createContext, Fragment, useContext, useEffect, useId, useMemo, useRef, useState } from "react";
import type { BlockOf, Picture, Term } from "./articles";
import type { Widget, WidgetViews } from "./articleSchema";
import { mark } from "./articleGestures";
import { isGrid, isNumberColumn, pasteCells, pasteChart, readNumber, writeNumber } from "./cells";
import { Brace } from "./drawings";
import { Area, Choices } from "./editing";
import { TextField, useAutoHeight } from "./fields";
import { SYMBOLS, explainFormula, formulaTerms, tidy } from "./formulas";
import { PlusIcon } from "./icons";
import type { Image } from "./Media";

/** Les éléments d'un article réglés avec des champs : formule, graphique, tableau, images. */

interface Tools {
  images: Image[];
  /** Ouvre la boîte des images. */
  pickImage: (then: (image: Image) => void) => void;
  notify: (message: string) => void;
}

export const ArticleTools = createContext<Tools>({ images: [], pickImage: () => {}, notify: () => {} });

/** Lit et change un élément. Chaque changement s'annule avec « Ctrl Z », comme une lettre tapée. */
function useWidget<K extends Widget["kind"]>({ node, editor, getPos, decorations }: NodeViewProps) {
  const data = node.attrs.data as BlockOf<K>;
  const change = (part: Partial<BlockOf<K>>) => {
    const position = getPos();
    if (position !== undefined) {
      const latest = editor.state.doc.nodeAt(position)!.attrs.data as BlockOf<K>;
      editor.view.dispatch(editor.state.tr.setNodeAttribute(position, "data", { ...latest, ...part }));
    }
  };
  const isOpen = isOpenIn(decorations);
  const open = (wanted: boolean) => mark(editor, { open: wanted ? (getPos() ?? null) : null });
  return { data, change, isOpen, open };
}

interface PanelProps {
  /** « Modifier la formule » */
  label: string;
  isOpen: boolean;
  onOpen: (open: boolean) => void;
  drawing: ReactNode;
  children: ReactNode;
}

/** Un clic sur le dessin ouvre ses réglages, dessous. Le bouton couvre le dessin sans le contenir : chacun garde son nom. */
function Panel({ label, isOpen, onOpen, drawing, children }: PanelProps) {
  const button = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const wasOpen = useRef(false);
  useEffect(() => {
    if (isOpen && !wasOpen.current) {
      // Le dessin et ses réglages tiennent à l'écran ensemble, quand il est assez haut.
      panel.current?.parentElement?.scrollIntoView({ block: "nearest", behavior: "instant" });
      panel.current?.querySelector<HTMLElement>("input, textarea")?.focus({ preventScroll: true });
    }
    wasOpen.current = isOpen;
  }, [isOpen]);
  const close = () => {
    onOpen(false);
    button.current?.focus({ preventScroll: true });
  };
  return (
    <>
      <div className="ad-rendu">
        {drawing}
        <button type="button" aria-expanded={isOpen} aria-label={label} ref={button} onClick={() => onOpen(!isOpen)} />
      </div>
      {isOpen && (
        <div
          className="ad-panneau"
          ref={panel}
          onKeyDown={(event) => {
            if (event.key === "Escape") {
              event.stopPropagation();
              close();
            }
          }}
        >
          {children}
          <div>
            <button type="button" className="ad-action" onClick={close}>
              Fermer
            </button>
          </div>
        </div>
      )}
    </>
  );
}

// ---------- formule ----------

/** Une formule trop large rétrécit d'un bloc, comme sur le site. */
function useFit(content: unknown) {
  const formula = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const element = formula.current!;
    const fit = () => {
      element.style.fontSize = "";
      const usual = parseFloat(getComputedStyle(element).fontSize);
      for (let size = 0.94; size >= 0.6 && element.scrollWidth > element.clientWidth; size -= 0.06) {
        element.style.fontSize = `${usual * size}px`;
      }
    };
    fit();
    void document.fonts.ready.then(fit);
    let width = element.clientWidth;
    const observer = new ResizeObserver(() => {
      if (element.clientWidth !== width) {
        width = element.clientWidth;
        fit();
      }
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [content]);
  return formula;
}

function FormulaDrawing({ terms, blue }: { terms: Term[]; blue: number }) {
  const safe = useMemo(() => terms.map(({ mathml }) => tidy(mathml)), [terms]);
  const formula = useFit(terms);
  return (
    <span className="ad-formule" ref={formula}>
      {terms.length ? (
        terms.map(({ label }, i) => (
          <Fragment key={i}>
            <span className={i === blue ? "ad-formule-cle" : undefined} dangerouslySetInnerHTML={{ __html: safe[i]! }} />
            {label.trim() ? (
              <>
                <Brace />
                <em>{label}</em>
              </>
            ) : (
              <>
                <i />
                <i />
              </>
            )}
          </Fragment>
        ))
      ) : (
        <span className="ad-discret">Formule</span>
      )}
    </span>
  );
}

/** Les symboles, puis le champ où la formule s'écrit. */
export function FormulaField({ latex, onChange }: { latex: string; onChange: (latex: string) => void }) {
  const id = useId();
  const area = useRef<HTMLTextAreaElement>(null);
  useAutoHeight(area);
  const error = latex.trim() && !formulaTerms(latex, []) ? explainFormula(latex) : "";
  return (
    <div>
      <div className="ad-symboles" role="group" aria-label="Symboles">
        {SYMBOLS.map(([sign, written, name]) => (
          <button
            key={sign}
            type="button"
            aria-label={name}
            title={name}
            // Un appui ne prend pas le curseur au champ.
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => {
              area.current!.focus();
              document.execCommand("insertText", false, needsSpace(area.current!, written) ? ` ${written}` : written);
            }}
          >
            {sign}
          </button>
        ))}
      </div>
      <div className={`ad-champ ${error ? "ad-champ--manque" : ""}`}>
        <label htmlFor={id}>Formule, avec les boutons ou en LaTeX</label>
        <textarea
          className="ad-saisie"
          id={id}
          ref={area}
          rows={1}
          spellCheck={false}
          autoCapitalize="none"
          autoComplete="off"
          data-field="latex"
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-error` : undefined}
          value={latex}
          onChange={(event) => onChange(event.target.value.replaceAll("\n", " "))}
        />
        {error && (
          <p className="ad-erreur" id={`${id}-error`} role="alert">
            {error}
          </p>
        )}
      </div>
    </div>
  );
}

/** « \cdot » suivi d'une lettre deviendrait une autre commande : une espace les sépare. */
const needsSpace = ({ value, selectionStart }: HTMLTextAreaElement, written: string) =>
  /^[a-zA-Z\\]/.test(written) && /\\[a-zA-Z]+$/.test(value.slice(0, selectionStart));

function FormulaView(props: NodeViewProps) {
  const { data, change, isOpen, open } = useWidget<"FORMULA">(props);
  const { latex, terms, key, spoken } = data;
  const rewrite = (written: string) => {
    if (!written.trim()) {
      change({ latex: written, terms: [], key: -1 });
      return;
    }
    // Tant que la formule n'est pas juste, son dernier dessin reste affiché.
    const next = formulaTerms(written, terms.map(({ label }) => label));
    change(next ? { latex: written, terms: next, key: next[key] && !next[key].operator ? key : -1 } : { latex: written });
  };
  return (
    <NodeViewWrapper>
      <Panel label="Modifier la formule" isOpen={isOpen} onOpen={open} drawing={<FormulaDrawing terms={terms} blue={key} />}>
        <FormulaField latex={latex} onChange={rewrite} />
        <ul className="ad-termes">
          {terms.map(
            ({ mathml, label, operator }, i) =>
              !operator && (
                <li key={i}>
                  <span aria-hidden="true" dangerouslySetInnerHTML={{ __html: tidy(mathml) }} />
                  <input
                    className="ad-saisie"
                    aria-label={`Mots sous le terme ${rank(terms, i)}`}
                    placeholder="Quelques mots"
                    value={label}
                    onChange={(event) => change({ terms: terms.map((term, j) => (j === i ? { ...term, label: event.target.value } : term)) })}
                  />
                  <button
                    type="button"
                    className="ad-action"
                    aria-pressed={i === key}
                    aria-label={`En bleu, terme ${rank(terms, i)}`}
                    onClick={() => change({ key: i === key ? -1 : i })}
                  >
                    En bleu
                  </button>
                </li>
              ),
          )}
        </ul>
        <SpokenField label="En toutes lettres, pour la lecture à voix haute" value={spoken} onChange={(written) => change({ spoken: written })} />
      </Panel>
    </NodeViewWrapper>
  );
}

const rank = (terms: Term[], index: number) => terms.slice(0, index + 1).filter(({ operator }) => !operator).length;

/** Un point bleu tant qu'il est vide : il est nécessaire pour publier (Q-03). */
function SpokenField({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  return <TextField label={label} name="spoken" long value={value} missing={!value.trim()} onChange={onChange} />;
}

// ---------- graphique ----------

interface ChartScript {
  chart: (frame: HTMLElement, data: Pick<BlockOf<"CHART">, "axis" | "marks" | "curves" | "key" | "spoken">) => () => void;
}

let script: Promise<ChartScript> | undefined;

/** Le script du site (choix 13) : ce que Harold voit est ce qui sera publié. */
function loadChart(): Promise<ChartScript> {
  script ??= (import(/* @vite-ignore */ document.documentElement.dataset.chart!) as Promise<ChartScript>).catch((failure: unknown) => {
    script = undefined;
    throw failure;
  });
  return script;
}

function Curves({ data: { axis, marks, curves, key } }: { data: BlockOf<"CHART"> }) {
  const frame = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    let clean = () => {};
    let isGone = false;
    loadChart()
      .then(({ chart }) => {
        if (isGone) {
          return;
        }
        clean = chart(frame.current!, { axis, marks, curves, key, spoken: "" });
      })
      .catch(() => {});
    return () => {
      isGone = true;
      clean();
    };
  }, [axis, marks, curves, key]);
  // Le script redessine la courbe quand il veut. Ici, c'est le bouton posé dessus qui prend le clavier.
  return <span className="ad-courbes" inert ref={frame} />;
}

/** Ce qui vient d'être ajouté est prêt à écrire, dès qu'il est dessiné. */
const focusSoon = (table: RefObject<HTMLElement | null>, cell: string) =>
  setTimeout(() => {
    const field = table.current?.querySelector<HTMLInputElement | HTMLTextAreaElement>(cell);
    field?.focus();
    field?.select();
  });

/** Un nombre en cours de frappe, comme « 2, », reste tel qu'il est écrit. */
function NumberInput({ value, onChange, ...input }: { value: number | null; onChange: (value: number | null) => void } & Omit<React.ComponentProps<"input">, "value" | "onChange">) {
  const [written, setWritten] = useState(() => writeNumber(value));
  const shown = readNumber(written) === value ? written : writeNumber(value);
  return (
    <input
      {...input}
      inputMode="decimal"
      value={shown}
      onChange={(event) => {
        setWritten(event.target.value);
        onChange(readNumber(event.target.value));
      }}
    />
  );
}

const MOST_CURVES = 3;
const FEWEST_VALUES = 2;
const without = <T,>(list: T[], index: number) => list.filter((_, i) => i !== index);
const replaced = <T,>(list: T[], index: number, item: T) => list.map((other, i) => (i === index ? item : other));

function ChartView(props: NodeViewProps) {
  const { data, change, isOpen, open } = useWidget<"CHART">(props);
  const { notify } = useContext(ArticleTools);
  const { title, axis, marks, curves, key, caption, spoken } = data;
  const table = useRef<HTMLDivElement>(null);
  // La dernière case touchée dit quelle valeur, ou quelle courbe, supprimer.
  const [place, setPlace] = useState({ curve: curves.length - 1, value: marks.length - 1 });
  const paste = (event: ClipboardEvent) => {
    const text = event.clipboardData.getData("text/plain");
    if (isGrid(text)) {
      event.preventDefault();
      const { tooMany, ...values } = pasteChart(data, text);
      change(values);
      if (tooMany) {
        notify("Un graphique montre trois courbes au plus. Les suivantes ne sont pas gardées.");
      }
    }
  };
  const changeCurve = (index: number, part: Partial<(typeof curves)[number]>) => change({ curves: replaced(curves, index, { ...curves[index]!, ...part }) });
  return (
    <NodeViewWrapper>
      <figure className="ad-graphique">
        <Area
          className="ad-graphique-titre"
          field="chart-title"
          label="Titre du graphique"
          placeholder="Titre du graphique"
          value={title}
          onChange={(written) => change({ title: written })}
        />
        <Panel label="Modifier le graphique" isOpen={isOpen} onOpen={open} drawing={<Curves data={data} />}>
          <div className="ad-tableau" ref={table} onPaste={paste}>
            <table>
              <thead>
                <tr>
                  <th>
                    <input aria-label="Nom de l’axe" placeholder="Axe" value={axis} onChange={(event) => change({ axis: event.target.value })} />
                  </th>
                  {marks.map((written, i) => (
                    <th key={i}>
                      <input
                        aria-label={`Repère ${i + 1}`}
                        value={written}
                        onFocus={() => setPlace({ ...place, value: i })}
                        onChange={(event) => change({ marks: replaced(marks, i, event.target.value) })}
                      />
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {curves.map(({ name, values }, i) => (
                  <tr key={i}>
                    <th>
                      <input
                        aria-label={`Nom de la courbe ${i + 1}`}
                        value={name}
                        onFocus={() => setPlace({ ...place, curve: i })}
                        onChange={(event) => changeCurve(i, { name: event.target.value })}
                      />
                    </th>
                    {marks.map((written, j) => (
                      <td key={j}>
                        <NumberInput
                          aria-label={`${name || `Courbe ${i + 1}`}, ${written || `repère ${j + 1}`}`}
                          value={values[j] ?? null}
                          onFocus={() => setPlace({ curve: i, value: j })}
                          onChange={(value) => changeCurve(i, { values: marks.map((_, k) => (k === j ? value : (values[k] ?? null))) })}
                        />
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="ad-actions">
            <button
              type="button"
              className="ad-action"
              onClick={() => {
                change({
                  marks: [...marks, nextMark(marks)],
                  curves: curves.map((curve) => ({ ...curve, values: marks.map((_, i) => curve.values[i] ?? null).concat(curve.values.at(-1) ?? null) })),
                });
                focusSoon(table, "thead :last-child > input");
              }}
            >
              Ajouter une valeur
            </button>
            {curves.length < MOST_CURVES && (
              <button
                type="button"
                className="ad-action"
                onClick={() => {
                  change({
                    curves: [...curves, { name: `Courbe ${curves.length + 1}`, values: curves[0]!.values.map((value) => value && Math.round(value * 9) / 10) }],
                  });
                  focusSoon(table, "tbody tr:last-child input");
                }}
              >
                Ajouter une courbe
              </button>
            )}
            {marks.length > FEWEST_VALUES && (
              <button
                type="button"
                className="ad-action"
                onClick={() => {
                  const index = Math.min(place.value, marks.length - 1);
                  change({ marks: without(marks, index), curves: curves.map((curve) => ({ ...curve, values: without(curve.values, index) })) });
                }}
              >
                Supprimer la valeur
              </button>
            )}
            {curves.length > 1 && (
              <button
                type="button"
                className="ad-action"
                onClick={() => {
                  const index = Math.min(place.curve, curves.length - 1);
                  change({ curves: without(curves, index), key: key === index ? 0 : key > index ? key - 1 : key });
                }}
              >
                Supprimer la courbe
              </button>
            )}
            <button
              type="button"
              className="ad-action"
              onClick={() => {
                notify("Copiez vos cellules, puis collez-les dans la première case.");
                table.current!.querySelector<HTMLElement>("tbody td input")!.focus();
              }}
            >
              Coller un tableau
            </button>
          </div>
          {curves.length > 1 && (
            <div className="ad-champ">
              <span className="ad-nom">Courbe en bleu</span>
              <Choices
                label="Courbe en bleu"
                single
                choices={curves.map(({ name }, i) => ({ value: String(i), name: name || `Courbe ${i + 1}` }))}
                chosen={[String(key)]}
                onChange={([chosen]) => change({ key: Number(chosen) })}
              />
            </div>
          )}
          <TextField label="Légende" name="caption" placeholder="Facultatif" value={caption} onChange={(written) => change({ caption: written })} />
          <SpokenField label="Ce que montre le graphique, pour la lecture à voix haute" value={spoken} onChange={(written) => change({ spoken: written })} />
        </Panel>
        {caption.trim() && <figcaption className="ad-legende">{caption}</figcaption>}
      </figure>
    </NodeViewWrapper>
  );
}

/** Après 10, 20, 30 vient 40. Après un mot, rien. */
function nextMark(marks: string[]): string {
  const [before, last] = marks.slice(-2).map(readNumber);
  return before != null && last != null ? writeNumber(Number((2 * last - before).toPrecision(12))) : "";
}

// ---------- tableau ----------

const FEWEST_LINES = 2;

function TableView(props: NodeViewProps) {
  const { data, change } = useWidget<"TABLE">(props);
  const { rows, caption } = data;
  const [place, setPlace] = useState({ row: rows.length - 1, column: rows[0]!.length - 1 });
  const width = rows[0]!.length;
  const table = useRef<HTMLTableElement>(null);
  const cell = (row: number, column: number) => (
    <div className="ad-case" data-texte={`${rows[row]![column] || (row ? "…" : "Colonne")} `}>
      <textarea
        rows={1}
        cols={1}
        data-case={`${row}.${column}`}
        aria-label={row ? `${rows[0]![column] || `Colonne ${column + 1}`}, ligne ${row}` : `Titre de la colonne ${column + 1}`}
        placeholder={row ? "…" : "Colonne"}
        value={rows[row]![column]}
        onFocus={() => setPlace({ row, column })}
        onChange={(event) => change({ rows: replaced(rows, row, replaced(rows[row]!, column, event.target.value.replace(/\s*\n\s*/g, " "))) })}
        onKeyDown={(event) => {
          // Comme dans un tableur, « Entrée » descend d'une case.
          if (event.key === "Enter") {
            event.preventDefault();
            event.currentTarget.closest("table")!.querySelector<HTMLElement>(`[data-case="${row + 1}.${column}"]`)?.focus();
          }
        }}
        onPaste={(event) => {
          const text = event.clipboardData.getData("text/plain");
          if (isGrid(text)) {
            event.preventDefault();
            change({ rows: pasteCells(rows, text, row, column) });
          }
        }}
      />
    </div>
  );
  const numbers = rows[0]!.map((_, column) => (isNumberColumn(rows, column) ? "ad-nombre" : undefined));
  return (
    <NodeViewWrapper>
      <figure className="ad-grille">
        <div>
          <table ref={table}>
            <thead>
              <tr>
                {rows[0]!.map((_, column) => (
                  <th key={column} scope="col" className={numbers[column]}>
                    {cell(0, column)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.slice(1).map((line, i) => (
                <tr key={i}>
                  {line.map((_, column) => (
                    <td key={column} className={numbers[column]}>
                      {cell(i + 1, column)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <Caption value={caption} onChange={(written) => change({ caption: written })} />
      </figure>
      <div className="ad-sous-bloc">
        <button
          type="button"
          className="ad-action"
          onClick={() => {
            change({ rows: [...rows, rows[0]!.map(() => "")] });
            focusSoon(table, `[data-case="${rows.length}.0"]`);
          }}
        >
          Ajouter une ligne
        </button>
        <button
          type="button"
          className="ad-action"
          onClick={() => {
            change({ rows: rows.map((line) => [...line, ""]) });
            focusSoon(table, `[data-case="0.${width}"]`);
          }}
        >
          Ajouter une colonne
        </button>
        {rows.length > FEWEST_LINES && (
          <button
            type="button"
            className="ad-action"
            // La ligne des titres reste : depuis un titre, c'est la dernière ligne qui part.
            onClick={() => change({ rows: without(rows, place.row > 0 && place.row < rows.length ? place.row : rows.length - 1) })}
          >
            Supprimer la ligne
          </button>
        )}
        {width > FEWEST_LINES && (
          <button type="button" className="ad-action" onClick={() => change({ rows: rows.map((line) => without(line, Math.min(place.column, width - 1))) })}>
            Supprimer la colonne
          </button>
        )}
      </div>
    </NodeViewWrapper>
  );
}

function Caption({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  return (
    <figcaption className="ad-legende">
      <Area field="caption" label="Légende" placeholder="Légende" value={value} onChange={onChange} />
    </figcaption>
  );
}

// ---------- images ----------

const noPicture = (): Picture => ({ image: null, name: "", value: "" });

function PicturesView(props: NodeViewProps) {
  const { data, change } = useWidget<"PICTURES">(props);
  const { images, pickImage } = useContext(ArticleTools);
  const { caption } = data;
  const pictures = data.pictures.length ? data.pictures : [noPicture()];
  const isCompared = pictures.length > 1;
  const choose = (index: number) => pickImage((image) => change({ pictures: replaced(pictures, index, { ...pictures[index]!, image: image.id }) }));
  const drawing = (id: string | null) => {
    const picture = images.find((image) => image.id === id)?.picture;
    return picture && <img src={picture.large} width={picture.width} height={picture.height} alt="" />;
  };
  return (
    <NodeViewWrapper>
      <figure className="ad-image">
        {isCompared ? (
          <div className="ad-trio">
            {pictures.map(({ image, name, value }, i) => (
              <div key={i}>
                <button
                  type="button"
                  className={image ? undefined : "ad-libre"}
                  aria-label={`${image ? "Changer" : "Choisir"} l’image ${i + 1}`}
                  data-field={image ? undefined : "picture"}
                  onClick={() => choose(i)}
                >
                  {drawing(image) ?? (
                    <>
                      <PlusIcon />
                      Choisir
                    </>
                  )}
                </button>
                <Area
                  field="picture-name"
                  label={`Nom de l’image ${i + 1}`}
                  placeholder="Nom"
                  value={name}
                  onChange={(written) => change({ pictures: replaced(pictures, i, { ...pictures[i]!, name: written }) })}
                />
                <Area
                  field="picture-value"
                  label={`Valeur de l’image ${i + 1}`}
                  placeholder="Valeur"
                  value={value}
                  onChange={(written) => change({ pictures: replaced(pictures, i, { ...pictures[i]!, value: written }) })}
                />
              </div>
            ))}
          </div>
        ) : (
          (drawing(pictures[0]!.image) ?? (
            <button type="button" className="ad-bandeau ad-bandeau--vide" data-field="picture" onClick={() => choose(0)}>
              <PlusIcon />
              Choisir une image
            </button>
          ))
        )}
        <Caption value={caption} onChange={(written) => change({ caption: written })} />
      </figure>
      <div className="ad-sous-bloc">
        {isCompared ? (
          <button type="button" className="ad-action" onClick={() => change({ pictures: [pictures.find(({ image }) => image) ?? noPicture()] })}>
            Revenir à une seule image
          </button>
        ) : (
          <>
            <button type="button" className="ad-action" onClick={() => choose(0)}>
              Changer l’image
            </button>
            <button type="button" className="ad-action" onClick={() => change({ pictures: [pictures[0]!, noPicture(), noPicture()] })}>
              Comparer trois images
            </button>
          </>
        )}
      </div>
    </NodeViewWrapper>
  );
}

const view = (component: (props: NodeViewProps) => ReactNode) => () =>
  // Un clic dans un champ reste dans ce champ. Une touche reste dans l'élément, même hors d'un champ : Firefox donne aussi
  // le curseur au cadre d'un tableau trop large, et Tab ou Retour arrière agirait alors sur le bloc choisi dans le texte.
  ReactNodeViewRenderer(component, {
    stopEvent: ({ event }) => event.type !== "dragstart" && (event instanceof KeyboardEvent || isField(event.target)),
    // Un élément est redessiné quand ses données changent, ou quand ses réglages s'ouvrent et se ferment.
    update: ({ oldNode, newNode, oldDecorations, newDecorations, updateProps }) => {
      if (oldNode !== newNode || isOpenIn(oldDecorations) !== isOpenIn(newDecorations)) {
        updateProps();
      }
      return true;
    },
  });

const isOpenIn = (decorations: readonly { spec: unknown }[]) => decorations.some(({ spec }) => (spec as { open?: boolean }).open);

const isField = (target: EventTarget | null) => target instanceof Element && Boolean(target.closest("input, textarea, button, label, .ad-panneau"));

export const WIDGET_VIEWS: WidgetViews = {
  pictures: view(PicturesView),
  formula: view(FormulaView),
  chart: view(ChartView),
  table: view(TableView),
};
