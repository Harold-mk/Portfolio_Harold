// La fiche d'un projet : le fil du récit, puis les images en grand.
const small = matchMedia("(max-width: 1159.98px)");
const calm = matchMedia("(prefers-reduced-motion: reduce)");

/** Un élément SVG, sans style écrit dans la page : la règle de sécurité du site l'interdit (SEC-10). */
const draw = (name, attributes, ...children) => {
  const element = document.createElementNS("http://www.w3.org/2000/svg", name);
  for (const [key, value] of Object.entries(attributes)) {
    element.setAttribute(key, value);
  }
  element.append(...children);
  return element;
};

// ---------- le fil : emmêlé devant le problème, un point par étape, tendu à la solution ----------

const KNOT = [
  [34, -84], [10, -52], [-30, -30], [-64, -2], [-60, 34], [-24, 46], [20, 26], [54, -8], [60, -42], [30, -60],
  [-12, -50], [-34, -18], [-22, 20], [16, 40], [56, 28], [66, -2], [36, -22], [-4, -8], [-16, 28], [-6, 70],
];

/** Une courbe souple qui passe par chaque point. */
const curve = (points) => {
  const directions = points.map((_, i) => {
    const before = points[Math.max(0, i - 1)];
    const after = points[Math.min(points.length - 1, i + 1)];
    const length = Math.hypot(after[0] - before[0], after[1] - before[1]) || 1;
    return [(after[0] - before[0]) / length, (after[1] - before[1]) / length];
  });
  let path = `M${points[0].map((value) => value.toFixed(1)).join(" ")}`;
  for (let i = 0; i < points.length - 1; i++) {
    const [from, to] = [points[i], points[i + 1]];
    const reach = Math.hypot(to[0] - from[0], to[1] - from[1]) * 0.36;
    const values = [
      from[0] + directions[i][0] * reach,
      from[1] + directions[i][1] * reach,
      to[0] - directions[i + 1][0] * reach,
      to[1] - directions[i + 1][1] * reach,
      ...to,
    ];
    path += `C${values.map((value) => value.toFixed(1)).join(" ")}`;
  }
  return path;
};

const followStory = (story) => {
  const rope = story.querySelector("[data-rope]");
  const problem = story.querySelector("[data-problem]");
  const steps = story.querySelector("[data-steps]");
  const solution = story.querySelector("[data-solution]");
  const first = problem ?? steps ?? solution;
  const last = solution ?? steps ?? problem;
  let state = null;

  const trace = () => {
    const origin = story.getBoundingClientRect();
    const edges = (element) => {
      const box = element.getBoundingClientRect();
      return [box.top - origin.top, box.bottom - origin.top];
    };
    const middle = (element) => edges(element).reduce((top, bottom) => (top + bottom) / 2);
    const isSmall = small.matches;
    const block = first.getBoundingClientRect();
    const scale = block.width / 824;
    const x = block.left - origin.left + (isSmall ? -32 : block.width * 0.085);
    const knotScale = isSmall ? 0.54 : scale;
    const knotX = isSmall ? x + 38 : x;
    const knotY = isSmall ? 66 : block.top - origin.top + 82 * scale;

    const stops = steps
      ? [...steps.querySelectorAll("h3")].map((title) => edges(title)[0] + parseFloat(getComputedStyle(title).fontSize) * 0.56)
      : [];
    const lastElement = [...last.children].filter((child) => !child.matches(".note")).pop();
    const number = lastElement.querySelector("dd");
    const end = number ? middle(number) : edges(lastElement)[1] - (isSmall ? 14 : 20 * scale);

    const points = [[knotX + (isSmall ? 14 : 58 * scale), 0]];
    if (!isSmall) {
      points.push([x + 66 * scale, (knotY - 84 * scale) * 0.45]);
    }
    points.push(...(isSmall ? KNOT.slice(0, -1) : KNOT).map(([u, v]) => [knotX + u * knotScale, knotY + v * knotScale]));
    const levels = [knotY + (isSmall ? 44 : 70 * knotScale), ...stops, end];
    if (isSmall) {
      const [top, bottom] = edges(first.previousElementSibling);
      points.push([x + 19, knotY + 44], [x + 4, (top + bottom) / 2 + 4], [x + 6, (bottom + levels[1]) / 2], [x, levels[1]]);
    }
    // Les vagues s'aplatissent à mesure que l'on approche de la solution.
    for (let i = isSmall ? 2 : 1; i < levels.length; i++) {
      const isLast = i === levels.length - 1;
      const wave = isLast ? 0 : (isSmall ? 9 : 34 * scale) * (1 - (i - 1) / (levels.length - 1)) ** 1.5;
      points.push([x + (i % 2 ? wave : -wave), (levels[i - 1] + levels[i]) / 2], [x, levels[i]]);
    }

    const path = curve(points);
    const read = draw("path", { d: path, stroke: "url(#rope-color)" });
    const marks = [...stops, end].map((y, i) =>
      draw("circle", { cx: x, cy: y, r: i === stops.length ? (isSmall ? 9 : 12) : isSmall ? 6 : 8 }),
    );
    rope.setAttribute("viewBox", `0 0 ${story.clientWidth} ${story.clientHeight}`);
    rope.replaceChildren(
      draw(
        "defs",
        {},
        draw(
          "linearGradient",
          { id: "rope-color", gradientUnits: "userSpaceOnUse", x1: 0, y1: knotY, x2: 0, y2: levels[Math.min(2, levels.length - 1)] },
          draw("stop", { offset: 0, class: "corde-debut" }),
          draw("stop", { offset: 1, class: "corde-fin" }),
        ),
      ),
      draw("path", { d: path, class: "corde-reste" }),
      read,
      ...marks,
    );

    // La hauteur atteinte à chaque endroit du tracé : elle sert à suivre la lecture.
    const length = read.getTotalLength();
    const count = Math.ceil(length / 4);
    const heights = [];
    for (let i = 0; i <= count; i++) {
      heights.push(Math.max(heights[i - 1] ?? 0, read.getPointAtLength((length * i) / count).y));
    }
    read.style.strokeDasharray = `${length} ${length}`;
    solution?.style.setProperty("--fin", `${(end - edges(solution)[0]).toFixed(1)}px`);
    state = {
      read,
      length,
      count,
      heights,
      marks,
      levels: [...stops, end],
      knotTop: knotY - 60 * knotScale,
      knotBottom: knotY + 159 * knotScale,
      entry: heights.findIndex((height) => height >= knotY - 60 * knotScale),
      exit: heights.findIndex((height) => height >= knotY + 69 * knotScale),
    };
    follow();
  };

  /** Le fil avance avec la lecture. Dans le nœud il avance régulièrement ; ensuite, il suit la hauteur lue. */
  const readLength = ({ length, count, heights, knotTop, knotBottom, entry, exit }) => {
    const line = innerHeight * 0.66 - story.getBoundingClientRect().top;
    const isAtTheEnd = innerHeight + scrollY >= document.documentElement.scrollHeight - 4;
    if (calm.matches || isAtTheEnd) {
      return length;
    }
    if (line <= 0) {
      return 0;
    }
    const reached = heights.findIndex((height) => height >= line);
    if (line < knotTop) {
      return (length * reached) / count;
    }
    if (line < knotBottom) {
      return (length * (entry + ((exit - entry) * (line - knotTop)) / (knotBottom - knotTop))) / count;
    }
    return reached < 0 ? length : (length * Math.max(reached, exit)) / count;
  };

  let frame = 0;
  const follow = () => {
    frame = 0;
    if (!state) {
      return;
    }
    const { read, length, count, heights, marks, levels } = state;
    const done = readLength(state);
    read.style.strokeDashoffset = (length - done).toFixed(1);
    const height = heights[Math.min(count, Math.round((done / length) * count))];
    marks.forEach((mark, i) => mark.classList.toggle("atteint", done >= length - 1 || height >= levels[i] - 1));
  };

  addEventListener("scroll", () => (frame ||= requestAnimationFrame(follow)), { passive: true });
  calm.addEventListener("change", follow);
  let tracing = 0;
  const retrace = () => {
    cancelAnimationFrame(tracing);
    tracing = requestAnimationFrame(trace);
  };
  new ResizeObserver(retrace).observe(story);
  document.fonts.ready.then(retrace);
};

const story = document.querySelector("[data-story]");
if (story) {
  followStory(story);
}

// ---------- les images en grand : les flèches du clavier, et le retour au même endroit ----------

const lens = document.querySelector("[data-lens]");
if (lens) {
  const buttons = [...document.querySelectorAll("button.cadre")];
  const picture = lens.querySelector("[data-picture]");
  const caption = lens.querySelector("[data-caption]");
  const previous = lens.querySelector("[data-previous]");
  const following = lens.querySelector("[data-following]");
  let shown = 0;
  let position = 0;

  const show = (index) => {
    shown = (index + buttons.length) % buttons.length;
    const button = buttons[shown];
    const source = button.querySelector("img");
    const large = new Image(source.getAttribute("width"), source.getAttribute("height"));
    large.src = button.dataset.large;
    large.alt = source.alt;
    large.classList.toggle("large", large.width / large.height > 1.25);
    picture.replaceChildren(large);
    picture.scrollLeft = 0;
    caption.textContent = button.dataset.legend;
  };
  const close = () => {
    position = scrollY;
    lens.close();
  };

  previous.hidden = following.hidden = buttons.length < 2;
  buttons.forEach((button, index) =>
    button.addEventListener("click", () => {
      show(index);
      lens.showModal();
    }),
  );
  previous.addEventListener("click", () => show(shown - 1));
  following.addEventListener("click", () => show(shown + 1));
  lens.querySelector("[data-close]").addEventListener("click", close);
  lens.addEventListener("cancel", () => (position = scrollY));
  lens.addEventListener("keydown", (event) => {
    if (buttons.length > 1 && event.key === "ArrowLeft") {
      show(shown - 1);
    } else if (buttons.length > 1 && event.key === "ArrowRight") {
      show(shown + 1);
    }
  });
  picture.addEventListener("click", (event) => {
    if (event.target === picture) {
      close();
    }
  });
  lens.addEventListener("close", () => {
    buttons[shown].focus({ preventScroll: true });
    scrollTo({ top: position, behavior: "instant" });
  });
}
