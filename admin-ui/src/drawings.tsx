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
