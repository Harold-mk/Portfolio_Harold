// Un graphique d'article, tracé à partir de ses valeurs (composant Graphique).
// Le même script sert au site, à l'aperçu et à l'éditeur : ce que Harold voit est ce qui est publié.
const SVG = "http://www.w3.org/2000/svg";
const MARGIN = 10;
const MOST_TICKS = 5;

const numbers = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 6 });
const isNumber = (value) => typeof value === "number" && Number.isFinite(value);

const add = (parent, name, attributes, text) => {
  const element = document.createElementNS(SVG, name);
  for (const [key, value] of Object.entries(attributes)) {
    element.setAttribute(key, value);
  }
  if (text !== undefined) {
    element.textContent = text;
  }
  parent.append(element);
  return element;
};

/**
 * Cinq graduations rondes au plus. L'axe part de zéro, sauf si les valeurs en sont trop loin pour qu'on y lise quelque chose.
 * @returns { ticks, low, high } les graduations, puis les deux bouts de l'axe
 */
export const scale = (values) => {
  let low = Math.min(...values);
  let high = Math.max(...values);
  if (low >= 0 && high - low > high * 0.3) {
    low = 0;
  } else if (high <= 0 && high - low > -low * 0.3) {
    high = 0;
  } else if (low === high) {
    low -= Math.abs(low) / 2 || 1;
    high += Math.abs(high) / 2 || 1;
  }
  const power = 10 ** Math.floor(Math.log10((high - low) / MOST_TICKS));
  const steps = [1, 2, 2.5, 5, 10, 20, 25, 50].map((times) => times * power);
  const count = (step) => Math.floor(high / step + 1e-9) - Math.floor(low / step + 1e-9) + 1;
  const step = steps.find((round) => count(round) <= MOST_TICKS);
  const first = Math.floor(low / step + 1e-9);
  const ticks = Array.from({ length: count(step) }, (_, i) => Number(((first + i) * step).toPrecision(12)));
  return { ticks, low: ticks[0], high: Math.max(high, ticks.at(-1)) };
};

/** Coupe un nom trop long pour la marge, entre deux mots. */
const lines = (name, widest, measure) => {
  const written = [""];
  for (const word of name.split(" ")) {
    const longer = `${written.at(-1)} ${word}`.trim();
    if (written.at(-1) && measure(longer) > widest) {
      written.push(word);
    } else {
      written[written.length - 1] = longer;
    }
  }
  return written;
};

/** Le trait d'une courbe. Une case vide la coupe. */
const path = (values, x, y) => {
  let drawn = "";
  values.forEach((value, i) => {
    if (isNumber(value)) {
      drawn += `${isNumber(values[i - 1]) ? "L" : "M"}${x(i).toFixed(1)} ${y(value).toFixed(1)}`;
      // Une valeur seule entre deux vides reste visible.
      drawn += !isNumber(values[i - 1]) && !isNumber(values[i + 1]) ? "h.01" : "";
    }
  });
  return drawn;
};

/** La courbe dont parle le texte en bleu, les autres en encre puis en gris tireté. */
const strokes = (curves, key) => {
  const others = [
    { stroke: "var(--encre)", "stroke-width": 2 },
    { stroke: "var(--gris-moyen)", "stroke-width": 2.5, "stroke-dasharray": "7 6" },
    { stroke: "var(--gris-moyen)", "stroke-width": 2.5, "stroke-dasharray": "0.1 6" },
  ];
  return curves.map((_, i) => (i === key ? { stroke: "var(--bleu)", "stroke-width": 4 } : others.shift()));
};

/**
 * Trace les courbes dans un cadre, et les retrace quand sa largeur change.
 * @param frame un bloc vide, dont la feuille de style fixe la hauteur
 * @param data { axis, marks, curves: [{ name, values }], key, spoken }
 */
export const chart = (frame, data) => {
  const curves = data.curves.filter(({ values }) => values.some(isNumber));
  if (!curves.length || !data.marks.length) {
    frame.replaceChildren();
    return () => {};
  }
  const key = curves.indexOf(data.curves[data.key]);
  const styles = strokes(curves, key);
  const last = data.marks.length - 1;
  const counted = data.marks.every((mark) => mark.trim() && Number.isFinite(Number(mark.replace(",", "."))));

  const svg = add(frame, "svg", { tabindex: 0, role: "img", "aria-label": data.spoken || curves.map(({ name }) => name).join(", ") });
  const bubble = document.createElement("div");
  bubble.className = "bulle";
  bubble.setAttribute("aria-hidden", "true");
  frame.replaceChildren(svg, bubble);

  let drawing;
  let pointed = -1;

  const draw = () => {
    const width = frame.clientWidth;
    if (!width) {
      return;
    }
    const height = frame.clientHeight || Math.round(width * 0.56);
    const narrow = width < 520;
    const zoom = narrow ? 1 : Math.max(0.86, width / 660);
    const size = narrow ? 15 : 16 * zoom;
    const hand = { "font-size": narrow ? 21 : 25 * zoom, "font-family": "var(--main)" };
    svg.setAttribute("viewBox", `0 0 ${width} ${height}`);
    svg.replaceChildren();
    const probe = add(svg, "text", { visibility: "hidden" });
    const measure = (style) => (text) => {
      Object.entries(style).forEach(([name, value]) => probe.setAttribute(name, value));
      probe.textContent = text;
      return probe.getComputedTextLength();
    };
    const plain = { "font-size": size, "font-family": "var(--font-texte)", fill: "var(--gris-doux)" };

    // À droite, la place des noms. Un nom trop long se coupe en lignes.
    const byHand = measure(hand);
    const names = curves.map(({ name }) => lines(name, narrow ? width * 0.27 : width * 0.24, byHand));
    const right = width - Math.max(...names.flat().map(byHand)) - 12;

    const { ticks, low, high } = scale(curves.flatMap(({ values }) => values.filter(isNumber)));
    const inText = measure(plain);
    const left = Math.max(...ticks.map((tick) => inText(numbers.format(tick)))) + 12;
    const bottom = height - 2.4 * size;
    const x = (i) => (last ? left + 6 + ((right - left - 6) * i) / last : (left + right) / 2);
    const y = (value) => bottom - ((bottom - MARGIN) * (value - low)) / (high - low);
    ticks.forEach((tick, i) => {
      add(svg, "path", { d: `M${left} ${y(tick)}H${right}`, stroke: tick === 0 || (i === 0 && ticks[0] > 0) ? "var(--gris-moyen)" : "var(--filet)", "stroke-width": tick === 0 ? 1.5 : 1 });
      add(svg, "text", { ...plain, x: left - 12, y: y(tick) + size * 0.34, "text-anchor": "end" }, numbers.format(tick));
    });

    // Autant de repères qu'il en tient sans se toucher. Le dernier porte le nom de l'axe : « étape 16 ».
    const marks = data.marks.map((mark, i) => (counted && i === last && data.axis ? `${data.axis.toLowerCase()} ${mark}` : mark));
    const widest = Math.max(...marks.slice(0, -1).map(inText), 1) + size;
    const every = Math.max(1, Math.ceil(widest / (last ? (right - left - 6) / last : width)));
    const lastWidth = inText(marks[last]);
    marks.forEach((mark, i) => {
      const isLast = i === last;
      const clear = x(i) + inText(mark) / 2 + size * 0.6 < x(last) + lastWidth * 0.5 - lastWidth;
      if (isLast ? true : i % every === 0 && clear) {
        add(svg, "text", { ...plain, x: x(i), y: bottom + size * 1.6, "text-anchor": "middle" }, mark);
      }
    });

    // La courbe en bleu passe devant les autres.
    const order = curves.map((_, i) => i).sort((a, b) => (a === key) - (b === key));
    for (const i of order) {
      add(svg, "path", { d: path(curves[i].values, x, y), fill: "none", "stroke-linejoin": "round", "stroke-linecap": "round", ...styles[i], "data-curve": i });
    }

    // Chaque nom au bout de sa courbe. Deux noms trop proches s'écartent, sans sortir du cadre.
    const line = hand["font-size"] * 1.05;
    const places = curves
      .map(({ values }, i) => ({ i, tall: names[i].length * line, middle: y(values.findLast(isNumber)) }))
      .sort((a, b) => a.middle - b.middle);
    let top = 0;
    for (const place of places) {
      place.top = Math.max(top, place.middle - place.tall / 2);
      top = place.top + place.tall;
    }
    let floor = bottom + size * 0.6;
    for (const place of places.toReversed()) {
      place.top = Math.min(place.top, floor - place.tall);
      floor = place.top;
    }
    for (const place of places) {
      const color = place.i === key ? "var(--bleu)" : styles[place.i].stroke === "var(--encre)" ? "var(--encre)" : "var(--gris-doux)";
      names[place.i].forEach((text, row) => add(svg, "text", { ...hand, x: right + 12, y: place.top + line * (row + 0.76), fill: color, "data-name": place.i }, text));
    }

    const guide = add(svg, "g", { opacity: 0 });
    add(guide, "path", { d: `M0 ${MARGIN - 4}V${bottom}`, stroke: "var(--gris-moyen)", "stroke-width": 1.5 });
    const dots = styles.map(({ stroke }) => add(guide, "circle", { r: 5.5, fill: stroke, stroke: "var(--fond)", "stroke-width": 2.5 }));
    probe.remove();
    drawing = { x, y, width, left: left + 6, right, guide, dots };
    pointed = -1;
    bubble.classList.remove("la");
  };

  const point = (wanted) => {
    const i = Math.max(0, Math.min(last, wanted));
    if (i === pointed || !drawing) {
      return;
    }
    pointed = i;
    const { x, y, width, guide, dots } = drawing;
    guide.setAttribute("opacity", 1);
    guide.setAttribute("transform", `translate(${x(i)} 0)`);
    const title = document.createElement("b");
    title.textContent = counted && data.axis ? `${data.axis} ${data.marks[i]}` : data.marks[i];
    bubble.replaceChildren(title);
    curves.forEach(({ name, values }, curve) => {
      dots[curve].setAttribute("opacity", isNumber(values[i]) ? 1 : 0);
      if (isNumber(values[i])) {
        dots[curve].setAttribute("cy", y(values[i]));
      }
      const row = document.createElement("span");
      const value = document.createElement("i");
      value.textContent = isNumber(values[i]) ? numbers.format(values[i]) : "–";
      row.append(name, value);
      bubble.append(row);
    });
    bubble.classList.add("la");
    const wide = bubble.offsetWidth;
    const beside = x(i) + 16 + wide > width ? x(i) - 16 - wide : x(i) + 16;
    bubble.style.transform = `translate(${Math.round(Math.max(0, Math.min(width - wide, beside)))}px, 8px)`;
  };
  const hide = () => {
    pointed = -1;
    drawing?.guide.setAttribute("opacity", 0);
    bubble.classList.remove("la");
  };
  const follow = (event) => {
    if (!drawing) {
      return;
    }
    const box = svg.getBoundingClientRect();
    const across = ((event.clientX - box.left) * drawing.width) / box.width;
    point(Math.round(((across - drawing.left) / (drawing.right - drawing.left)) * last));
  };

  svg.addEventListener("pointermove", follow);
  svg.addEventListener("pointerdown", follow);
  // Au doigt, la bulle reste après le toucher. Elle part quand on touche ailleurs.
  svg.addEventListener("pointerleave", (event) => event.pointerType === "mouse" && hide());
  const elsewhere = (event) => !svg.contains(event.target) && hide();
  document.addEventListener("pointerdown", elsewhere);
  svg.addEventListener("blur", hide);
  svg.addEventListener("focus", () => svg.matches(":focus-visible") && point(last));
  svg.addEventListener("keydown", (event) => {
    const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
    if (step) {
      event.preventDefault();
      point(pointed < 0 ? last : pointed + step);
    } else if (event.key === "Home" || event.key === "End") {
      event.preventDefault();
      point(event.key === "Home" ? 0 : last);
    } else if (event.key === "Escape") {
      hide();
    }
  });

  let known = 0;
  const size = new ResizeObserver(() => {
    if (frame.clientWidth !== known) {
      known = frame.clientWidth;
      draw();
    }
  });
  size.observe(frame);
  // Les noms changent de largeur quand la police écrite à la main arrive.
  document.fonts.addEventListener("loadingdone", draw);

  return () => {
    size.disconnect();
    document.removeEventListener("pointerdown", elsewhere);
    document.fonts.removeEventListener("loadingdone", draw);
  };
};
