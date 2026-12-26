// Le sommaire d'un article ou d'une page légale : le point descend avec la lecture. Replié au départ sur un petit écran.
const small = matchMedia("(max-width: 1159.98px)");
const text = document.querySelector("[data-text]");
const summary = document.querySelector("[data-summary]");
const head = summary.querySelector("summary");
const dot = summary.querySelector("[data-dot]");
const links = [...summary.querySelectorAll("a")];
const titles = links.map((link) => document.getElementById(decodeURIComponent(link.hash.slice(1))));
let places = [];

const placeDot = () => {
  if (small.matches) {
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

const place = () => {
  if (!small.matches) {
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
new ResizeObserver(place).observe(text);
document.fonts.ready.then(place);
