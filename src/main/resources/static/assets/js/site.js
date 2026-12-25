// Éléments communs à toutes les pages : mode, langue, menu du téléphone, notes et fil du bas de page.
const root = document.documentElement;

const remember = (key, value) => {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Stockage refusé : le choix vaut pour cette page seulement.
  }
};

// Mode clair ou sombre (Q-06, U-02)
document.querySelector("[data-toggle-theme]").addEventListener("click", () => {
  const deviceIsDark = matchMedia("(prefers-color-scheme: dark)").matches;
  const current = root.dataset.theme ?? (deviceIsDark ? "dark" : "light");
  root.dataset.theme = current === "dark" ? "light" : "dark";
  remember("theme", root.dataset.theme);
});

// Langue : le lien mène déjà à la même page, il reste à retenir le choix (U-02)
const otherLanguage = document.querySelector("[data-choose-language]");
otherLanguage.addEventListener("click", () => remember("language", otherLanguage.hreflang));

// Menu du téléphone
const menu = document.getElementById("menu");
const menuButton = document.querySelector("[data-toggle-menu]");
const isOpen = () => menu.classList.contains("la");
const setOpen = (open) => {
  menu.classList.toggle("la", open);
  menuButton.setAttribute("aria-expanded", String(open));
  menuButton.textContent = open ? menuButton.dataset.close : menuButton.dataset.open;
};

menuButton.addEventListener("click", () => setOpen(!isOpen()));
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && isOpen()) {
    setOpen(false);
    menuButton.focus();
  }
});
document.addEventListener("click", (event) => {
  if (isOpen() && !menuButton.contains(event.target) && !menu.contains(event.target)) {
    setOpen(false);
  }
});

// Notes manuscrites et coups de marqueur : ils s'écrivent à leur arrivée à l'écran, sauf si le visiteur réduit les animations
if (!matchMedia("(prefers-reduced-motion: reduce)").matches) {
  const arrival = new IntersectionObserver(
    (entries) => {
      for (const { isIntersecting, target } of entries) {
        if (isIntersecting) {
          target.classList.remove("note--attend", "marqueur--attend");
          arrival.unobserve(target);
        }
      }
    },
    { threshold: 0.6 },
  );
  for (const drawn of document.querySelectorAll(".note, .marqueur")) {
    drawn.classList.add(drawn.classList.contains("note") ? "note--attend" : "marqueur--attend");
    arrival.observe(drawn);
  }
}

// Fil détendu du bas de page, tendu jusqu'à la signature quelle que soit la largeur de l'écran
const line = document.querySelector("[data-footer-line]");
const signature = document.querySelector("[data-footer-signature]");
const drawLine = () => {
  const box = line.getBoundingClientRect();
  const target = signature.getBoundingClientRect();
  const { width, height } = box;
  const endX = target.left - box.left - 14;
  const endY = target.top - box.top + target.height * 0.62;
  const points = [
    [-20, height * 0.3],
    [endX * 0.16, height * 0.42],
    [endX * 0.42, height * 0.8],
    [endX * 0.7, height * 0.62],
    [endX, endY],
  ];

  let path = `M${points[0]}`;
  for (let i = 0; i < points.length - 1; i++) {
    const [before, from, to, after] = [points[Math.max(0, i - 1)], points[i], points[i + 1], points[Math.min(points.length - 1, i + 2)]];
    path += `C${from[0] + (to[0] - before[0]) / 6} ${from[1] + (to[1] - before[1]) / 6}`;
    path += ` ${to[0] - (after[0] - from[0]) / 6} ${to[1] - (after[1] - from[1]) / 6} ${to[0]} ${to[1]}`;
  }

  line.setAttribute("viewBox", `0 0 ${width} ${height}`);
  line.querySelector("path").setAttribute("d", path);
  const gradient = line.querySelector("linearGradient");
  gradient.setAttribute("x1", width * 0.2);
  gradient.setAttribute("x2", width * 0.6);
};
drawLine();
new ResizeObserver(drawLine).observe(line);
document.fonts.ready.then(drawLine);
