// Un article : le sommaire qui suit la lecture, les définitions dans la marge, les formules, les graphiques et le code à copier.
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
    let top = Math.max(words[i].getClientRects()[0].top - origin - 2 * unit, above + 18 * unit);
    for (const figure of figures) {
      if (top < figure.bottom && top + height > figure.top) {
        top = figure.top - height >= above + 18 * unit ? figure.top - height : figure.bottom;
      }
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

// ---------- le sommaire : le point descend avec la lecture ----------

const summary = document.querySelector("[data-summary]");
const links = summary ? [...summary.querySelectorAll("a")] : [];
const titles = links.map((link) => document.getElementById(decodeURIComponent(link.hash.slice(1))));
const dot = summary?.querySelector("[data-dot]");
let places = [];

const placeDot = () => {
  if (!summary || small.matches) {
    links.forEach((link) => link.removeAttribute("aria-current"));
    return;
  }
  const eye = innerHeight * 0.34;
  const tops = titles.map((title) => title.getBoundingClientRect().top);
  const current = tops.findLastIndex((top) => top <= eye);
  let y = places[0];
  if (current >= 0) {
    const next = tops[current + 1] ?? text.getBoundingClientRect().bottom;
    const read = Math.min(1, Math.max(0, (eye - tops[current]) / (next - tops[current] || 1)));
    y = places[current] + ((places[current + 1] ?? places[current]) - places[current]) * read;
  }
  dot.style.setProperty("--y", `${y}px`);
  links.forEach((link, i) => (i === Math.max(0, current) ? link.setAttribute("aria-current", "true") : link.removeAttribute("aria-current")));
};

if (summary) {
  const head = summary.querySelector("summary");
  /** Toujours ouvert sur ordinateur, replié au départ sur un petit écran. */
  const fold = () => {
    summary.open = !small.matches;
    if (small.matches) {
      head.removeAttribute("tabindex");
    } else {
      head.tabIndex = -1;
    }
  };
  head.addEventListener("click", (event) => small.matches || event.preventDefault());
  links.forEach((link) => link.addEventListener("click", () => (summary.open = !small.matches)));
  small.addEventListener("change", fold);
  fold();
  dot.hidden = false;
  summary.dataset.ready = "";
  let waiting = 0;
  addEventListener(
    "scroll",
    () => {
      waiting ||= requestAnimationFrame(() => {
        waiting = 0;
        placeDot();
      });
    },
    { passive: true },
  );
}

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
  if (summary && !small.matches) {
    const origin = dot.parentNode.getBoundingClientRect().top;
    places = links.map((link) => {
      const { top, height } = link.getBoundingClientRect();
      return top - origin + height / 2;
    });
  }
  placeDot();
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
