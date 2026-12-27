// Le fil d'une page de message : coupé quand la page n'existe pas, emmêlé quand le site est indisponible. Il est décoratif.
const line = document.querySelector("[data-message-line]");
const small = matchMedia("(max-width: 1159.98px)");

// Une courbe : deux points d'appui, puis l'arrivée, en parts de la largeur et de la hauteur.
const CUT = {
  large: [
    { from: [-0.02, 0.93], curves: [[[0.1, 0.82], [0.2, 0.87], [0.3, 0.895]], [[0.42, 0.925], [0.51, 0.93], [0.565, 0.83]], [[0.613, 0.742], [0.607, 0.65], [0.578, 0.65]], [[0.562, 0.65], [0.555, 0.675], [0.547, 0.705]]] },
    { from: [1.02, 0.2], curves: [[[0.93, 0.28], [0.862, 0.36], [0.862, 0.47]], [[0.862, 0.56], [0.893, 0.63], [0.92, 0.624]], [[0.938, 0.62], [0.94, 0.59], [0.948, 0.57]]] },
  ],
  small: [
    { from: [-0.02, 0.66], curves: [[[0.08, 0.48], [0.2, 0.5], [0.3, 0.58]], [[0.41, 0.67], [0.47, 0.8], [0.39, 0.87]], [[0.33, 0.92], [0.28, 0.85], [0.295, 0.765]]] },
    { from: [1.02, 0.12], curves: [[[0.86, 0.16], [0.73, 0.28], [0.735, 0.42]], [[0.74, 0.56], [0.83, 0.64], [0.885, 0.61]], [[0.915, 0.59], [0.92, 0.55], [0.925, 0.51]]] },
  ],
};

// Un fil emmêlé : des points autour d'un centre, entre deux bouts qui sortent de l'écran.
const KNOT = [[-62, 20], [-20, 46], [26, 26], [58, -8], [60, -42], [30, -60], [-12, -50], [-34, -18], [-22, 20], [16, 40], [56, 28], [66, -2], [36, -22], [-4, -8], [-34, 24], [-10, 58], [44, 56], [92, 30]];
const TANGLED = {
  large: { center: [0.76, 0.6], size: 1.75, before: [[-0.02, 0.94], [0.22, 0.92], [0.5, 0.84]], after: [[0.94, 0.66], [1.02, 0.6]] },
  small: { center: [0.5, 0.5], size: 1, before: [[-0.02, 0.84], [0.16, 0.72]], after: [[0.88, 0.6], [1.02, 0.5]] },
};

const write = (points) => points.map((point) => point.map((value) => value.toFixed(1)).join(" ")).join(" ");

/** Une courbe qui passe par tous ces points sans angle. */
const smooth = (points) => {
  const last = points.length - 1;
  const directions = points.map((point, i) => {
    const before = points[Math.max(0, i - 1)];
    const after = points[Math.min(last, i + 1)];
    const reach = Math.hypot(point[0] - before[0], point[1] - before[1]) || 1;
    const next = Math.hypot(after[0] - point[0], after[1] - point[1]) || 1;
    const x = ((point[0] - before[0]) / reach) * next + ((after[0] - point[0]) / next) * reach;
    const y = ((point[1] - before[1]) / reach) * next + ((after[1] - point[1]) / next) * reach;
    const length = Math.hypot(x, y) || 1;
    return [x / length, y / length];
  });
  let path = `M${write([points[0]])}`;
  for (let i = 0; i < last; i++) {
    const [from, to] = [points[i], points[i + 1]];
    const pull = Math.hypot(to[0] - from[0], to[1] - from[1]) * 0.36;
    path += `C${write([
      [from[0] + directions[i][0] * pull, from[1] + directions[i][1] * pull],
      [to[0] - directions[i + 1][0] * pull, to[1] - directions[i + 1][1] * pull],
      to,
    ])}`;
  }
  return path;
};

const draw = () => {
  const { width, height } = line.getBoundingClientRect();
  const shape = small.matches ? "small" : "large";
  const place = ([x, y]) => [x * width, y * height];
  let paths;
  if (line.dataset.messageLine === "cut") {
    paths = CUT[shape].map(({ from, curves }) => `M${write([place(from)])}${curves.map((curve) => `C${write(curve.map(place))}`).join("")}`);
  } else {
    const { center, size, before, after } = TANGLED[shape];
    const [x, y] = place(center);
    // Le nœud garde ses proportions : il suit l'échelle de l'écran, pas la forme de la fenêtre.
    const unit = size * (small.matches ? Math.min(width / 390, 1.5) : Math.min(1.5, Math.max(0.79, Math.min(innerWidth / 1440, Math.max(innerHeight, 660) / 830))));
    paths = [smooth([...before.map(place), ...KNOT.map((point) => [x + point[0] * unit, y + point[1] * unit]), ...after.map(place)])];
  }
  line.setAttribute("viewBox", `0 0 ${width} ${height}`);
  const color = line.querySelector("linearGradient");
  color.setAttribute("x1", width * 0.12);
  color.setAttribute("x2", width * 0.62);
  const drawn = [...line.querySelectorAll("path")];
  paths.forEach((path, i) => drawn[i].setAttribute("d", path));
};

draw();
line.addEventListener("animationend", () => line.classList.add("fil--pose"), { once: true });
new ResizeObserver(draw).observe(line);
