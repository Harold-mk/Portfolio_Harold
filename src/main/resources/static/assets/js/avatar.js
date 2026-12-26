// L'avatar de l'accueil (P-10, V-02). L'image fixe s'affiche avec la page. Ses gestes se chargent ensuite, et la remplacent.
// Elle reste, ou revient, si le visiteur réduit les animations, si l'appareil est trop lent ou si un fichier manque.
const stage = document.querySelector("[data-avatar]");
const picture = stage.querySelector("img.avatar");
const calm = matchMedia("(prefers-reduced-motion: reduce)");
const narrow = matchMedia("(max-width: 1159.98px)");

/** Un appareil est trop lent si les images mettent plus de temps que cela à arriver. */
const PATIENCE = 10_000;
/** Il l'est aussi s'il dessine moins d'images par seconde pendant l'essai du départ. */
const SLOWEST_RATE = 30;
const TRIAL = 2_000;

/** Ce qui dessine et ce qui bouge, une fois les fichiers arrivés. */
let scene = null;
let isLoading = false;
/** Un abandon vaut jusqu'au prochain chargement de la page. */
let hasGivenUp = navigator.connection?.saveData === true;
let isOnScreen = false;

const load = async () => {
  isLoading = true;
  // Un téléphone reçoit toujours les petites images. Un ordinateur aussi, si elles suffisent à son écran.
  const isSmallEnough = narrow.matches || picture.clientWidth * devicePixelRatio <= 1116;
  const { content } = stage.querySelector(`[data-gestures=${isSmallEnough ? "small" : "large"}]`);
  const images = [...content.querySelectorAll("data")].map(({ value }) => {
    const image = new Image();
    image.src = value;
    return image;
  });
  const { map, motion, drawing, face } = stage.dataset;
  const cancel = new AbortController();
  const readMap = async () => {
    const answer = await fetch(map, { signal: cancel.signal });
    if (!answer.ok) {
      throw new Error("Les données des gestes manquent.");
    }
    return answer.arrayBuffer();
  };

  let timer;
  const tooLate = new Promise((_, refuse) => {
    timer = setTimeout(refuse, PATIENCE, new Error("Les gestes mettent trop de temps à arriver."));
  });
  try {
    const files = Promise.all([import(motion), import(drawing), import(face), readMap(), ...images.map((image) => image.decode())]);
    const [motions, drawings, faces, data] = await Promise.race([files, tooLate]);
    const [base, foot, blink, ...gazes] = images;
    const figure = document.createElement("canvas");
    figure.className = "avatar avatar--vivant";
    const steam = document.createElement("canvas");
    steam.className = "vapeur vapeur--vivante";
    for (const canvas of [figure, steam]) {
      canvas.setAttribute("aria-hidden", "true");
    }
    const drawFace = faces.createFace(gazes, data);
    scene = {
      figure,
      steam,
      motion: motions.createMotion(),
      drawFigure: drawings.createFigure(figure, { base, foot, blink, gazes }, data, drawFace),
      drawSteam: drawings.createSteam(steam),
    };
    // Le premier dessin est le même que l'image fixe : l'échange ne se voit pas.
    scene.drawFigure(scene.motion.state);
    picture.after(figure, steam, risingSymbols());
  } catch {
    // Rien ne s'affiche : l'image fixe suffit. Ce qui arrive encore est annulé.
    hasGivenUp = true;
    cancel.abort();
    for (const image of images) {
      image.removeAttribute("src");
    }
  }
  clearTimeout(timer);
  isLoading = false;
};

/** Les symboles qui montent sont une copie de ceux qui sont immobiles. */
const risingSymbols = () => {
  const symbols = stage.querySelector(".symboles").cloneNode(true);
  symbols.className = "symboles symboles--vivants";
  return symbols;
};

// ---------- la boucle : elle s'arrête quand l'avatar n'est pas visible ----------

let request = 0;
let last = 0;
let trial = null;

const canMove = () => scene !== null && !hasGivenUp && !calm.matches;

const tick = (now) => {
  request = 0;
  const { motion, drawFigure, drawSteam } = scene;
  motion.advance(last ? Math.min(50, now - last) / 1000 : 0);
  last = now;
  drawFigure(motion.state);
  drawSteam(motion.state.time);
  if (isTooSlow(now)) {
    // L'appareil retrouve aussi la mémoire que prenaient les gestes.
    hasGivenUp = true;
    scene = null;
    update();
    for (const drawn of stage.querySelectorAll(".avatar--vivant, .vapeur--vivante, .symboles--vivants")) {
      drawn.remove();
    }
    return;
  }
  request = requestAnimationFrame(tick);
};

const isTooSlow = (now) => {
  if (trial === "passed") {
    return false;
  }
  trial ??= { start: now, count: -1 };
  trial.count++;
  if (now - trial.start < TRIAL) {
    return false;
  }
  // Deux images de marge : un téléphone qui s'économise en dessine 30 tout juste.
  const isSlow = trial.count + 2 < (SLOWEST_RATE * (now - trial.start)) / 1000;
  trial = "passed";
  return isSlow;
};

/** Met la page en accord avec les réglages du visiteur et la place de l'avatar à l'écran. */
const update = () => {
  const isAlive = canMove();
  const isDrawing = isAlive && isOnScreen && !document.hidden;
  stage.classList.toggle("toile--vivante", isAlive);
  stage.classList.toggle("toile--repos", !isDrawing);
  if (isDrawing && !request) {
    last = 0;
    request = requestAnimationFrame(tick);
  } else if (!isDrawing) {
    cancelAnimationFrame(request);
    request = 0;
    if (trial !== "passed") {
      trial = null;
    }
  }
};

const start = async () => {
  if (!scene && !isLoading && !hasGivenUp && !calm.matches) {
    await load();
  }
  update();
};

// ---------- le regard suit la souris ou le doigt ----------

const look = ({ clientX, clientY, pointerType }) => {
  if (request) {
    const box = scene.figure.getBoundingClientRect();
    scene.motion.lookAt((clientX - box.left) / box.width, (clientY - box.top) / box.width, pointerType !== "mouse");
  }
};
addEventListener("pointermove", look, { passive: true });
addEventListener("pointerdown", look, { passive: true });
document.documentElement.addEventListener("mouseleave", () => scene?.motion.lookAway());

new IntersectionObserver(([entry]) => {
  isOnScreen = entry.isIntersecting;
  update();
}).observe(stage);
document.addEventListener("visibilitychange", update);
calm.addEventListener("change", start);

// Les images des gestes passent après toute la page (Q-02).
if (document.readyState === "complete") {
  start();
} else {
  addEventListener("load", start, { once: true });
}
