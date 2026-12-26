/** Dessins à la main du design system. Ils sont décoratifs : le texte à côté dit la même chose. */

export function SignatureLine() {
  return (
    <svg className="dessin-signature" viewBox="0 0 300 30" preserveAspectRatio="none" aria-hidden="true">
      <path
        fill="var(--encre)"
        d="M4.2 21.2L10.3 21.4L16.3 21.2L22.3 20.8L28.3 20.5L34.3 20.1L40.2 19.3L46.2 18.5L52.1 17.8L58.2 17.0L64.2 16.3L70.4 15.7L76.2 15.1L81.9 14.6L87.7 14.1L93.5 13.7L99.3 13.3L105.2 13.0L111.2 12.8L117.2 12.6L123.4 12.5L129.8 12.5L136.3 12.4L143.1 12.4L150.0 12.4L155.2 12.4L160.6 12.4L166.1 12.5L171.7 12.5L177.5 12.6L183.3 12.8L189.3 13.0L195.3 13.2L201.4 13.5L207.6 13.9L213.8 14.3L220.1 14.8L226.4 15.2L232.7 15.6L239.1 15.8L245.5 15.8L251.9 15.7L258.3 15.5L264.7 15.2L271.0 15.0L277.4 14.7L283.6 14.5L289.8 14.2L296.0 13.8L296.0 12.2L289.9 11.3L283.8 10.6L277.5 9.9L271.3 9.1L265.0 8.3L258.7 7.5L252.3 6.8L245.9 6.1L239.6 5.5L233.2 5.2L226.8 5.0L220.5 4.9L214.2 4.9L207.9 4.8L201.7 4.7L195.6 4.6L189.5 4.4L183.6 4.3L177.7 4.1L171.9 3.9L166.2 3.8L160.7 3.7L155.3 3.6L150.0 3.6L143.0 3.6L136.3 3.7L129.7 3.8L123.3 4.0L117.0 4.2L110.9 4.4L104.9 4.6L98.9 4.8L93.0 5.0L87.2 5.3L81.3 5.6L75.5 5.9L69.6 6.3L63.3 6.8L57.0 7.5L50.9 8.3L44.9 9.1L38.9 10.0L32.9 11.0L27.1 12.5L21.3 13.9L15.5 15.4L9.7 16.9L3.8 18.8Z"
      />
    </svg>
  );
}

/** Le trait de pinceau sous la rubrique ouverte. */
export function BrushMark() {
  return (
    <svg viewBox="0 0 300 100" preserveAspectRatio="none" aria-hidden="true">
      <path d="M1 5C80 3 210 8 299 4L298.7 35L300 64L298.6 96C210 98 90 95 1.5 97L.7 66L1.7 36Z" />
    </svg>
  );
}

/** Le trait sous le mot choisi. */
export function UnderLine() {
  return (
    <svg className="ad-soulignement" viewBox="0 0 300 30" preserveAspectRatio="none" aria-hidden="true">
      <path
        fill="var(--bleu)"
        d="M2.9 13.1L9.0 14.5L15.1 15.7L21.2 16.8L27.3 17.9L33.4 18.8L39.6 19.3L45.8 19.8L52.0 20.4L58.2 20.9L64.4 21.5L70.7 22.0L77.1 22.4L83.5 22.7L90.0 22.8L96.1 22.6L102.3 22.3L108.4 21.9L114.6 21.3L120.9 20.7L127.1 20.1L133.3 19.6L139.6 19.1L145.9 18.7L152.2 18.2L158.6 17.8L164.9 17.3L171.2 16.8L177.5 16.3L183.8 15.8L190.2 15.4L196.3 15.1L202.5 15.0L208.8 14.9L215.0 14.9L221.3 15.0L227.6 15.1L233.9 15.1L240.2 14.9L246.5 14.5L252.8 14.0L259.2 13.4L265.5 12.9L271.8 12.4L278.1 11.9L284.4 11.4L290.7 10.8L297.0 10.0L297.0 8.0L290.7 7.5L284.3 7.3L278.0 7.1L271.7 6.9L265.3 6.7L259.0 6.4L252.7 6.2L246.3 6.0L240.0 5.8L233.7 5.9L227.4 6.3L221.1 6.7L214.8 7.2L208.5 7.6L202.3 8.0L196.1 8.4L189.8 8.6L183.5 8.9L177.1 9.1L170.7 9.5L164.3 9.9L158.0 10.4L151.6 11.0L145.3 11.6L139.1 12.1L132.8 12.6L126.6 13.0L120.4 13.2L114.2 13.4L108.1 13.4L102.0 13.4L96.0 13.3L90.0 13.2L83.7 13.1L77.4 13.0L71.2 12.9L65.0 12.7L58.8 12.4L52.6 12.1L46.5 11.6L40.3 11.0L34.2 10.4L28.0 10.2L21.8 10.1L15.6 10.2L9.4 10.4L3.1 10.9Z"
      />
    </svg>
  );
}

/** Les cinq dessins du site, et leurs proportions. Les deux premiers se posent sur un fond clair. */
export const COVERS: Record<string, { name: string; size: string; light?: boolean }> = {
  LEARNING: { name: "Machine Learning", size: "142 96", light: true },
  PLAIN: { name: "Sans sujet", size: "142 96", light: true },
  INTELLIGENCE: { name: "Intelligence artificielle", size: "400 352" },
  DEVELOPMENT: { name: "Développement", size: "400 250" },
  FINANCE: { name: "Finance", size: "960 600" },
};

function CoverDrawing({ drawing }: { drawing: string }) {
  return (
    <svg viewBox={`0 0 ${(COVERS[drawing] ?? COVERS.PLAIN!).size}`} aria-hidden="true">
      <use href={`${document.documentElement.dataset.drawings}#${drawing.toLowerCase()}`} />
    </svg>
  );
}

/** Le dessin d'une catégorie, à la place de l'image d'un projet qui n'en a pas. */
export function Cover({ drawing }: { drawing: string }) {
  return (
    <span className={`ad-couverture ${COVERS[drawing]?.light ? "ad-couverture--claire" : ""}`}>
      <CoverDrawing drawing={drawing} />
    </span>
  );
}

/** Les dessins des étiquettes du blog. */
export const TAG_DRAWINGS: Record<string, string> = {
  LEARNING: "Machine Learning",
  INTELLIGENCE: "Intelligence artificielle",
  FINANCE: "Finance",
  NEWS: "Actualité",
  TIPS: "Astuces",
};

export function TagDrawing({ drawing }: { drawing: string }) {
  return (
    <svg viewBox="0 0 142 96" aria-hidden="true">
      <use href={`${document.documentElement.dataset.tags}#${drawing.toLowerCase()}`} />
    </svg>
  );
}

/** La petite image d'une ligne : celle du projet, ou le dessin de sa catégorie. */
export function Thumbnail({ image, drawing }: { image: string | null; drawing: string }) {
  if (image) {
    return (
      <span className="ad-vignette">
        <img src={image} alt="" loading="lazy" />
      </span>
    );
  }
  return COVERS[drawing]?.light ? (
    <span className="ad-vignette ad-vignette--dessin">
      <CoverDrawing drawing={drawing} />
    </span>
  ) : (
    <span className="ad-vignette">
      <Cover drawing={drawing} />
    </span>
  );
}

/** L'accolade sous un terme d'une formule. */
export function Brace() {
  return (
    <svg viewBox="0 0 100 14" preserveAspectRatio="none" aria-hidden="true">
      <path
        fill="currentColor"
        d="M2.9 3.3L5.8 4.9L8.8 6.4L12.0 7.6L15.2 8.8L18.5 9.7L21.9 10.3L25.2 10.3L28.8 9.9L32.3 9.2L35.8 8.5L38.9 8.0L41.6 7.9L43.5 8.2L45.6 9.5L47.4 11.4L49.8 13.2L50.2 12.8L49.0 10.1L47.3 7.7L44.5 5.8L41.7 5.4L38.6 5.5L35.3 6.1L31.8 6.7L28.4 7.4L25.1 7.8L22.1 7.7L19.0 7.2L15.9 6.4L12.8 5.3L9.7 4.2L6.4 3.3L3.1 2.7Z"
      />
      <path
        fill="currentColor"
        d="M50.3 13.2L52.6 11.5L54.4 9.5L56.5 8.1L58.4 7.8L61.1 8.0L64.3 8.5L67.7 9.2L71.2 9.8L74.8 10.3L78.1 10.2L81.5 9.6L84.8 8.7L88.0 7.6L91.2 6.4L94.2 4.9L97.1 3.2L96.9 2.8L93.6 3.3L90.3 4.2L87.2 5.3L84.1 6.4L81.0 7.2L77.9 7.8L74.9 7.8L71.6 7.4L68.1 6.8L64.7 6.1L61.4 5.6L58.3 5.4L55.5 5.9L52.7 7.7L50.9 10.1L49.7 12.8Z"
      />
    </svg>
  );
}
