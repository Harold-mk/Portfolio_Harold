// Le blog : les étiquettes, et les articles affichés huit par huit (U-08).
const block = document.querySelector("[data-blog]");

if (block) {
  const STEP = 8;
  const list = block.querySelector("[data-months]");
  const months = [...list.querySelectorAll("[data-month]")];
  const rows = [...list.querySelectorAll("li")];
  const latest = block.querySelector("[data-latest]");
  const filters = block.querySelector("[data-filters]");
  const buttons = [...filters.querySelectorAll("button")];
  const more = block.querySelector("[data-more]");
  const status = block.querySelector("[data-list-status]");
  let kind = "";
  let shown = 0;
  let speaking = 0;

  /** Sans tri, le dernier article est déjà montré en grand. */
  const matching = () => rows.filter((row, i) => (kind ? row.dataset.kinds.split(" ").includes(kind) : i > 0));

  const show = (count, alreadyThere) => {
    const chosen = matching();
    shown = Math.min(count, chosen.length);
    latest.hidden = Boolean(kind);
    list.classList.toggle("mois-liste--tri", Boolean(kind));
    for (const row of rows) {
      row.hidden = true;
      row.classList.remove("entre");
    }
    chosen.slice(0, shown).forEach((row, i) => {
      row.hidden = false;
      if (alreadyThere !== undefined && i >= alreadyThere) {
        row.style.setProperty("--rang", i - alreadyThere);
        void row.offsetWidth;
        row.classList.add("entre");
      }
    });
    months.forEach((month) => (month.hidden = !month.querySelector("li:not([hidden])")));
    more.hidden = shown === chosen.length;
    return chosen[alreadyThere];
  };

  const choose = (button) => {
    kind = button.dataset.filter;
    buttons.forEach((other) => other.setAttribute("aria-pressed", other === button));
  };
  for (const button of buttons) {
    button.addEventListener("click", () => {
      if (kind === button.dataset.filter) {
        return;
      }
      choose(button);
      show(STEP, 0);
      clearTimeout(speaking);
      status.textContent = `${filters.dataset.shown} ${kind ? button.textContent.trim() : filters.dataset.every}.`;
    });
  }

  more.querySelector("button").addEventListener("click", () => {
    const first = show(shown + STEP, shown);
    status.textContent = "";
    // Un même message répété n'est pas relu : il change après un instant.
    speaking = setTimeout(() => (status.textContent = status.dataset.moreShown), 50);
    first?.querySelector("a").focus({ preventScroll: true });
  });

  // L'étiquette d'un article mène ici, avec son filtre déjà choisi.
  const asked = buttons.find((button) => button.dataset.filter && button.dataset.filter === location.hash.slice(1));
  if (asked) {
    choose(asked);
  }
  filters.hidden = buttons.length < 3;
  show(STEP);
  list.dataset.ready = "";
}
