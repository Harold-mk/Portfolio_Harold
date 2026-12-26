// Réalisations : les filtres par catégorie, et les projets affichés par rangées entières.
const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
const block = document.querySelector("[data-work]");

if (block) {
  const list = block.querySelector("[data-cards]");
  const cards = [...list.children];
  const filters = block.querySelector("[data-filters]");
  const buttons = [...filters.querySelectorAll("button")];
  const note = block.querySelector("[data-formula-note]");
  const more = block.querySelector("[data-more]");
  const status = block.querySelector("[data-work-status]");

  /** Trois rangées sur ordinateur, quatre sur tablette, cinq projets sur téléphone. */
  const STEPS = [5, 8, 9];
  const columns = () => Math.min(STEPS.length, getComputedStyle(list).gridTemplateColumns.split(" ").length);
  const step = () => STEPS[columns() - 1];

  let kind = "";
  let shown = 0;
  let speaking = 0;
  const matching = () => cards.filter((card) => !kind || card.dataset.kinds.split(" ").includes(kind));

  /** Montre les premiers projets du filtre. Les nouveaux entrent l'un après l'autre. */
  const show = (count, alreadyThere) => {
    const chosen = matching();
    shown = Math.min(count, chosen.length);
    for (const card of cards) {
      card.hidden = true;
      card.classList.remove("entre");
    }
    chosen.slice(0, shown).forEach((card, i) => {
      card.hidden = false;
      if (alreadyThere !== undefined && i >= alreadyThere) {
        card.style.setProperty("--rang", i - alreadyThere);
        void card.offsetWidth;
        card.classList.add("entre");
      }
    });
    more.hidden = shown === chosen.length;
    return chosen[alreadyThere];
  };

  const usual = buttons[0].dataset.formula;
  /** La formule de la catégorie s'écrit de nouveau à chaque choix. */
  const writeNote = (formula) => {
    note.firstElementChild.textContent = formula || usual;
    if (!calm) {
      note.classList.add("note--attend");
      void note.offsetWidth;
      requestAnimationFrame(() => note.classList.remove("note--attend"));
    }
  };

  for (const button of buttons) {
    button.addEventListener("click", () => {
      if (kind === button.dataset.filter) {
        return;
      }
      kind = button.dataset.filter;
      buttons.forEach((other) => other.setAttribute("aria-pressed", other === button));
      show(step(), 0);
      writeNote(button.dataset.formula);
      clearTimeout(speaking);
      status.textContent = `${filters.dataset.shown} ${kind ? button.textContent.trim() : filters.dataset.every}.`;
    });
  }

  more.querySelector("button").addEventListener("click", () => {
    const first = show(shown + step(), shown);
    status.textContent = "";
    // Un même message répété n'est pas relu : il change après un instant.
    speaking = setTimeout(() => (status.textContent = status.dataset.moreShown), 50);
    first?.querySelector("a").focus({ preventScroll: true });
  });

  // La note « la suite » se réécrit chaque fois qu'elle revient à l'écran.
  if (!calm) {
    const next = more.querySelector(".note");
    new IntersectionObserver((entries) => entries.forEach(({ isIntersecting }) => next.classList.toggle("note--attend", !isIntersecting))).observe(more);
  }

  // Une fenêtre redimensionnée garde sa dernière rangée pleine.
  let known = columns();
  addEventListener("resize", () => {
    const now = columns();
    if (now !== known) {
      known = now;
      show(Math.ceil(Math.max(shown, step()) / now) * now);
    }
  });

  // Sans souris, les projets au milieu de l'écran reprennent leurs couleurs.
  if (matchMedia("(hover: none)").matches) {
    let waiting = 0;
    const color = () => {
      waiting = 0;
      const middle = innerHeight / 2;
      for (const card of cards) {
        const { top, bottom } = card.getBoundingClientRect();
        card.classList.toggle("vif", !card.hidden && top <= middle && bottom >= middle);
      }
    };
    addEventListener("scroll", () => (waiting ||= requestAnimationFrame(color)), { passive: true });
    color();
  }

  filters.hidden = false;
  show(step());
}
