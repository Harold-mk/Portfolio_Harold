// Le dessin de l'avatar et de la vapeur de sa tasse. Toutes les mesures sont celles de l'image entière : 1 674 x 878 pixels.
// Les petites images ont les mêmes cases, plus petites : le dessin les met à la bonne place.
const WIDTH = 1674;
const HEIGHT = 878;
const FACE = { x: 76, y: 9, width: 306, height: 311, columns: 6, rows: 3 };
const FOOT = { x: 1328, y: 22, width: 341, height: 432, columns: 7, rows: 5 };
const EYES = { width: 146, height: 96, columns: 17, rows: 9 };
/** Le bord d'une case se fond dans l'image fixe sur cette largeur. */
const FADE = 16;

const createCanvas = (width, height) => {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  return canvas;
};

const ease = (low, high, value) => {
  const share = Math.min(1, Math.max(0, (value - low) / (high - low)));
  return share * share * (3 - 2 * share);
};

/** Une case d'une planche d'images : opaque au milieu, transparente au bord. */
const createMask = (zone, width, height) => {
  const mask = createCanvas(width, height);
  const pen = mask.getContext("2d");
  const pixels = pen.createImageData(width, height);
  const fade = (FADE * width) / zone.width;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const edge = Math.min(x + 0.5, width - x - 0.5, y + 0.5, height - y - 0.5);
      pixels.data[4 * (y * width + x) + 3] = Math.round(255 * ease(0, fade, edge));
    }
  }
  pen.putImageData(pixels, 0, 0);
  return mask;
};

/** Mêle plusieurs cases d'une même zone, puis fond leur bord. */
const createBlender = (zone, sheet) => {
  const width = sheet.naturalWidth / zone.columns;
  const height = sheet.naturalHeight / zone.rows;
  const mask = createMask(zone, width, height);
  const canvas = createCanvas(width, height);
  const pen = canvas.getContext("2d");
  const blend = (layers) => {
    pen.globalCompositeOperation = "copy";
    pen.globalAlpha = 0;
    pen.drawImage(mask, 0, 0);
    pen.globalCompositeOperation = "lighter";
    for (const [image, cell, share] of layers) {
      if (share > 0.003) {
        pen.globalAlpha = share;
        pen.drawImage(image, (cell % zone.columns) * width, Math.floor(cell / zone.columns) * height, width, height, 0, 0, width, height);
      }
    }
    pen.globalAlpha = 1;
    pen.globalCompositeOperation = "destination-in";
    pen.drawImage(mask, 0, 0);
    return canvas;
  };
  return { mask, blend };
};

/** @param drawFace dessine le visage avec la carte graphique, ou null : les images se fondent alors l'une dans l'autre. */
export const createFigure = (canvas, { base, foot, blink, gazes }, data, drawFace) => {
  const face = createBlender(FACE, gazes[0]);
  const shoe = createBlender(FOOT, foot);
  const zones = [
    [FACE, face],
    [FOOT, shoe],
  ];
  const place = (pen, image, { x, y, width, height }) => pen.drawImage(image, x, y, width, height);
  const open = (target) => {
    target.width = base.naturalWidth;
    target.height = base.naturalHeight;
    const pen = target.getContext("2d");
    pen.scale(target.width / WIDTH, target.height / HEIGHT);
    return pen;
  };

  // L'image fixe, avec un trou à la place du visage et du pied.
  const backdrop = createCanvas(1, 1);
  const cutter = open(backdrop);
  cutter.drawImage(base, 0, 0, WIDTH, HEIGHT);
  cutter.globalCompositeOperation = "destination-out";
  for (const [zone, { mask }] of zones) {
    place(cutter, mask, zone);
  }

  // Le cadre des yeux fermés, pour chaque direction du regard : gauche, haut, droite, bas.
  const eyes = new Int16Array(data, 17 * 9 * 15 * 4, 17 * 9 * 4);
  const eyeScale = [blink.naturalWidth / EYES.columns / EYES.width, blink.naturalHeight / EYES.rows / EYES.height];

  const blendFace = (x, y) => {
    const [column, row] = [Math.min(15, Math.floor(x)), Math.min(7, Math.floor(y))];
    // Le passage est resserré : l'image reste franche entre deux directions.
    const [right, down] = [ease(0.12, 0.88, x - column), ease(0.12, 0.88, y - row)];
    return face.blend([
      [gazes[row], column, (1 - right) * (1 - down)],
      [gazes[row], column + 1, right * (1 - down)],
      [gazes[row + 1], column, (1 - right) * down],
      [gazes[row + 1], column + 1, right * down],
    ]);
  };

  const pen = open(canvas);
  let drawn = "";
  return (state) => {
    const position = (state.foot + 1) * 16;
    const key = [state.gazeX.toFixed(3), state.gazeY.toFixed(3), position.toFixed(2), state.blink.toFixed(2)].join();
    if (key === drawn) {
      return;
    }
    drawn = key;
    pen.globalAlpha = 1;
    pen.globalCompositeOperation = "copy";
    pen.drawImage(backdrop, 0, 0, WIDTH, HEIGHT);
    pen.globalCompositeOperation = "lighter";
    place(pen, drawFace?.(state.gazeX, state.gazeY) ?? blendFace(state.gazeX, state.gazeY), FACE);
    const step = Math.min(31, Math.floor(position));
    const layers = [
      [foot, step, 1 - (position - step)],
      [foot, step + 1, position - step],
    ];
    place(pen, shoe.blend(layers), FOOT);
    if (state.blink > 0.01) {
      const [column, row] = [Math.round(state.gazeX), Math.round(state.gazeY)];
      const [left, top, right, bottom] = eyes.subarray(4 * (row * 17 + column));
      const [width, height] = [right - left, bottom - top];
      const [sx, sy] = eyeScale;
      pen.globalCompositeOperation = "source-over";
      pen.globalAlpha = state.blink;
      pen.drawImage(blink, column * EYES.width * sx, row * EYES.height * sy, width * sx, height * sy, left, top, width, height);
    }
  };
};

// ---------- la vapeur : trois volutes, chacune faite de deux traits qui montent l'un après l'autre ----------

const VOLUTES = [
  { x: 36, height: 63.8, phase: 0, delay: 0 },
  { x: 53, height: 91.2, phase: 1.9, delay: 0.3 },
  { x: 68, height: 57, phase: 4.1, delay: 0.62 },
];
const LENGTH = 0.64;
const POINTS = 24;

export const createSteam = (canvas) => {
  const pen = canvas.getContext("2d");
  const drawStroke = ({ x, height, phase }, time, progress) => {
    const head = Math.min(1, progress);
    const tail = Math.max(0, progress - LENGTH);
    const length = head - tail;
    pen.globalAlpha = 0.95 * ease(0.05, 0.3, length) * (1 - 0.6 * ease(0.62, 1, (head + tail) / 2));
    if (pen.globalAlpha < 0.02) {
      return;
    }
    const at = (i) => {
      const share = tail + (head - tail) * (i / POINTS);
      return [x + (2 + 7 * share) * Math.sin(2 * Math.PI * (share * 1.05 - time * 0.2) + phase) + share * 3, 100 - share * height];
    };
    for (let i = 1; i <= POINTS; i++) {
      const thickness = Math.sin(Math.PI * Math.min(0.98, Math.max(0.02, (i - 0.5) / POINTS))) ** 0.6;
      pen.lineWidth = 3.1 * thickness * (0.55 + 0.45 * ease(0.1, 0.5, length));
      pen.beginPath();
      pen.moveTo(...at(i - 1));
      pen.lineTo(...at(i));
      pen.stroke();
    }
  };
  return (time) => {
    // Un changement de taille efface le dessin et ses réglages : tout se repose à chaque image.
    const density = Math.min(2, devicePixelRatio);
    const [width, height] = [Math.round(canvas.clientWidth * density), Math.round(canvas.clientHeight * density)];
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    pen.setTransform(width / 100, 0, 0, width / 100, 0, 0);
    pen.clearRect(0, 0, 100, 112);
    pen.lineCap = "round";
    // La couleur vient du design system, et change avec le mode clair ou sombre.
    pen.strokeStyle = getComputedStyle(canvas).color;
    for (const volute of VOLUTES) {
      for (const half of [0, 0.5]) {
        drawStroke(volute, time, ((time / 4.6 + volute.delay + half) % 1) * (1 + LENGTH));
      }
    }
  };
};
