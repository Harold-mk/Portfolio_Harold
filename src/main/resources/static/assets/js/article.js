// Un article : les définitions dans la marge, les formules, les graphiques et le code à copier.
const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
const small = matchMedia("(max-width: 1159.98px)");
const text = document.querySelector("[data-text]");
const scaled = () => parseFloat(getComputedStyle(text).fontSize) / 21;

// ---------- les définitions, en face de leur mot, sans se toucher ni toucher une image large ----------

const notes = [...text.querySelectorAll(".glose")];
const words = [...text.querySelectorAll("dfn")];
const wide = [...text.querySelectorAll(".large")];

const placeNotes = () => {
  if (small.matches) {
    notes.forEach((note) => (note.style.top = ""));
    return;
  }
  const unit = scaled();
  const origin = text.getBoundingClientRect().top;
  const figures = wide.map((figure) => {
    const { top, bottom } = figure.getBoundingClientRect();
    return { top: top - origin - 14 * unit, bottom: bottom - origin + 14 * unit };
  });
  let above = -Infinity;
  notes.forEach((note, i) => {
    const height = note.offsetHeight;
    const highest = above + 18 * unit;
    let top = Math.max(words[i].getClientRects()[0].top - origin - 2 * unit, highest);
    const touching = (at) => figures.find((figure) => at < figure.bottom && at + height > figure.top);
    const higher = (touching(top)?.top ?? top + height) - height;
    if (higher >= highest && !touching(higher)) {
      top = higher;
    }
    // Pas la place au-dessus de l'image : la définition passe dessous, et plus bas encore si une autre image suit de près.
    for (let figure = touching(top); figure; figure = touching(top)) {
      top = figure.bottom;
    }
    note.style.top = `${top}px`;
    above = top + height;
  });
};

if (!calm) {
  const arrival = new IntersectionObserver(
    (entries) => {
      for (const { isIntersecting, target } of entries) {
        if (isIntersecting) {
          target.classList.remove("glose--attend");
          arrival.unobserve(target);
        }
      }
    },
    { threshold: 0.6 },
  );
  for (const note of notes) {
    note.classList.add("glose--attend");
    arrival.observe(note);
  }
}

// ---------- les formules : trop large, une formule rapetisse, puis défile ----------

const SMALLEST = 0.6;
const formulas = [...text.querySelectorAll(".formule")];
const fitFormulas = () => {
  for (const formula of formulas) {
    formula.classList.remove("formule--defile");
    formula.removeAttribute("tabindex");
    formula.style.fontSize = "";
    const usual = parseFloat(getComputedStyle(formula).fontSize);
    for (let size = 0.94; size >= SMALLEST && formula.scrollWidth > formula.clientWidth; size -= 0.06) {
      formula.style.fontSize = `${usual * size}px`;
    }
    if (formula.scrollWidth > formula.clientWidth) {
      formula.classList.add("formule--defile");
      formula.tabIndex = 0;
    }
  }
};

// ---------- ce qui défile seul s'atteint au clavier, le reste ne l'arrête pas ----------

const scrolling = [...text.querySelectorAll("[data-scroll]")];
const markScrolling = () => scrolling.forEach((block) => (block.tabIndex = block.scrollWidth > block.clientWidth ? 0 : -1));

// ---------- le code à copier ----------

if (navigator.clipboard) {
  for (const button of text.querySelectorAll("[data-copy]")) {
    const usual = button.textContent;
    let back = 0;
    button.setAttribute("aria-live", "polite");
    button.hidden = false;
    button.addEventListener("click", async () => {
      await navigator.clipboard.writeText(button.closest(".code").querySelector("code").textContent);
      button.textContent = button.dataset.copied;
      clearTimeout(back);
      back = setTimeout(() => (button.textContent = usual), 1600);
    });
  }
}

const place = () => {
  fitFormulas();
  markScrolling();
  placeNotes();
};
place();
// Une image ou une police qui arrive déplace le texte, une fenêtre qui change de taille aussi.
let known = "";
new ResizeObserver(() => {
  const now = `${text.clientWidth} ${text.clientHeight}`;
  if (now !== known) {
    known = now;
    place();
  }
}).observe(text);
document.fonts.ready.then(place);

// ---------- les polices et les graphiques du texte, après l'image du haut ----------

const finish = () => {
  text.dataset.loaded = "";
  // Lire une hauteur lance la demande des polices tout de suite : « ready » les attend alors aussi.
  void text.offsetHeight;
  document.fonts.ready.then(place);
  const charts = [...text.querySelectorAll("[data-chart]")];
  if (charts.length) {
    import(text.dataset.chartScript).then(
      ({ chart }) => charts.forEach((figure) => chart(figure.querySelector("[data-frame]"), JSON.parse(figure.dataset.chart))),
      // Le script n'est pas arrivé : le tableau des valeurs prend la place du dessin.
      () => charts.forEach((figure) => figure.classList.add("graphique--tableau")),
    );
  }
};
/** « Chargée » ne veut pas dire « affichée » : l'image du haut se décode, puis se peint à l'image suivante de l'écran. */
const afterCover = async () => {
  await document.querySelector(".article-tete img")?.decode().catch(() => {});
  requestAnimationFrame(() => requestAnimationFrame(finish));
};
if (document.readyState === "complete") {
  afterCover();
} else {
  addEventListener("load", afterCover, { once: true });
}
