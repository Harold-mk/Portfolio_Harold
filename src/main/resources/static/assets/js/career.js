// À propos et Réalisations : le fil qui porte le portrait, qui date le parcours et qui relie une compétence à ses projets.
const small = matchMedia("(max-width: 1159.98px)");
const calm = matchMedia("(prefers-reduced-motion: reduce)");

/** Un élément SVG. Ses couleurs sont des jetons du design system. */
const draw = (name, attributes, ...children) => {
  const element = document.createElementNS("http://www.w3.org/2000/svg", name);
  for (const [key, value] of Object.entries(attributes)) {
    element.setAttribute(key, value);
  }
  element.append(...children);
  return element;
};

const gradient = (id, ends, ...stops) =>
  draw(
    "defs",
    {},
    draw(
      "linearGradient",
      { id, gradientUnits: "userSpaceOnUse", x1: 0, y1: 0, x2: 0, y2: 0, ...ends },
      ...stops.map(([offset, color, opacity = 1]) => draw("stop", { offset, "stop-color": `var(--${color})`, "stop-opacity": opacity })),
    ),
  );

/** Une courbe souple qui passe par chaque point. */
const smooth = (points) => {
  let path = `M${points[0].map((value) => value.toFixed(1)).join(" ")}`;
  for (let i = 0; i < points.length - 1; i++) {
    const [before, from, to, after] = [points[Math.max(0, i - 1)], points[i], points[i + 1], points[Math.min(points.length - 1, i + 2)]];
    const values = [
      from[0] + (to[0] - before[0]) / 6,
      from[1] + (to[1] - before[1]) / 6,
      to[0] - (after[0] - from[0]) / 6,
      to[1] - (after[1] - from[1]) / 6,
      ...to,
    ];
    path += `C${values.map((value) => value.toFixed(1)).join(" ")}`;
  }
  return path;
};

/** Le dessin a la taille de son bloc : une unité vaut un pixel. */
const fit = (thread, block) => thread.setAttribute("viewBox", `0 0 ${block.clientWidth} ${block.clientHeight}`);

/** Le haut et le bas d'un élément, mesurés depuis son bloc. */
const edgesIn = (block) => {
  const origin = block.getBoundingClientRect().top;
  return (element) => {
    const { top, bottom } = element.getBoundingClientRect();
    return [top - origin, bottom - origin];
  };
};

// ---------- le fil détendu du haut de page, qui passe derrière le portrait ----------

const traceOpening = (block) => {
  const thread = block.querySelector(".fil");
  const { clientWidth: width, clientHeight: height } = block;
  const middle = height - width * 0.3;
  // Sur ordinateur, les hauteurs se comptent depuis le haut de l'en-tête.
  const above = block.getBoundingClientRect().top + scrollY;
  const at = (share) => (height + above) * share - above;
  const points = small.matches
    ? [
        [-20, middle - width * 0.1],
        [width * 0.14, middle + width * 0.02],
        [width * 0.36, middle + width * 0.07],
        [width * 0.62, middle - width * 0.02],
        [width * 0.86, middle - width * 0.14],
        [width + 20, middle - width * 0.13],
      ]
    : [
        [-20, at(0.86)],
        [width * 0.12, at(0.925)],
        [width * 0.32, at(0.945)],
        [width * 0.52, at(0.9)],
        [width * 0.68, at(0.775)],
        [width * 0.82, at(0.66)],
        [width * 0.94, at(0.6)],
        [width + 20, at(0.615)],
      ];
  fit(thread, block);
  thread.replaceChildren(
    gradient("fil-portrait", { x1: width * 0.25, x2: width * 0.72 }, [0, "encre"], [1, "bleu"]),
    draw("path", { d: smooth(points), stroke: "url(#fil-portrait)", "stroke-width": small.matches ? 3 : 4.5 }),
  );
};

// ---------- le fil de la formation : épais et bleu au présent, plus fin vers le passé ----------

const traceEducation = (block) => {
  const thread = block.querySelector(".fil");
  const isSmall = small.matches;
  const x = isSmall ? 20 : block.clientWidth * 0.085;
  const swing = isSmall ? 7 : 30;
  const end = block.clientHeight + (isSmall ? 30 : 90);
  const edges = edgesIn(block);
  const stops = [...block.querySelectorAll("li")].map((item) => {
    const title = item.querySelector("h3");
    return { y: edges(title)[0] + parseFloat(getComputedStyle(title).fontSize) * 0.56, isOngoing: item.matches(".en-cours") };
  });
  const points = isSmall ? [[x - 3, 8]] : [[x - swing * 0.5, stops[0].y * 0.1]];
  if (!isSmall && block.closest("section").previousElementSibling?.matches(".histoire")) {
    // Il descend de la bande noire, qui passe devant lui.
    points.unshift([x + swing * 2.2, -190]);
  }
  stops.forEach(({ y }, i) => {
    points.push([x, y], [x + (i % 2 ? -swing : swing), (y + (stops[i + 1]?.y ?? end)) / 2]);
  });
  points.push([x - swing * 0.3, end]);

  fit(thread, block);
  thread.replaceChildren(
    gradient("fil-formation", { y1: stops[0].y, y2: end }, [0, stops[0].isOngoing ? "bleu" : "gris-moyen"], [0.72, "gris-moyen"], [1, "gris-moyen", 0]),
    draw("path", { d: smooth(points), stroke: "url(#fil-formation)", "stroke-width": isSmall ? 3 : 4.5 }),
    ...stops.map(({ y, isOngoing }) =>
      draw("circle", {
        cx: x,
        cy: y,
        r: (isOngoing ? 11 : 7) * (isSmall ? 0.8 : 1),
        fill: `var(--${isOngoing ? "bleu" : "fond"})`,
        stroke: `var(--${isOngoing ? "fond" : "gris-moyen"})`,
        "stroke-width": isOngoing ? 4 : 3,
      }),
    ),
  );
};

// ---------- le fil des expériences : pointillés vers la prochaine, trait épais pour une durée, point pour un moment ----------

const traceExperience = (block) => {
  const thread = block.querySelector(".fil");
  const isSmall = small.matches;
  const x = isSmall ? 20 : block.clientWidth * 0.085;
  const swing = isSmall ? 6 : 24;
  const end = block.clientHeight + (isSmall ? 30 : 80);
  const edges = edgesIn(block);
  const stops = [...block.querySelectorAll("li:not(.apres)")].map((item) => {
    const [top, bottom] = edges(item.querySelector("h3"));
    const stop = {
      isLasting: "lasting" in item.dataset,
      y: (top + bottom) / 2,
      top: edges(item.querySelector(".quand"))[0] + 6,
      bottom: edges(item.querySelector(".fait"))[1] - 8,
    };
    const length = item.querySelector(".duree");
    if (length && !isSmall) {
      // L'accolade a la hauteur du trait, à sa gauche.
      const scale = block.clientWidth / 824;
      const { right } = item.getBoundingClientRect();
      length.style.setProperty("--h", `${stop.bottom - stop.top}px`);
      length.style.setProperty("--haut", `${(stop.top + stop.bottom) / 2 - edges(item)[0]}px`);
      length.style.setProperty("--droite", `${right - block.getBoundingClientRect().left - x + 32 * scale}px`);
    }
    return stop;
  });

  const call = block.querySelector(".apres .note");
  const first = stops[0].isLasting ? stops[0].top : stops[0].y;
  const callY = call ? edges(call).reduce((top, bottom) => (top + bottom) / 2) : 0;
  const points = call ? [[x, callY], [x + swing * 0.7, (callY + first) / 2]] : [[x - swing * 0.5, first * 0.1]];
  stops.forEach((stop, i) => {
    const side = i % 2 ? 1 : -1;
    if (stop.isLasting) {
      points.push([x, stop.top], [x + side * swing * 0.35, (stop.top + stop.bottom) / 2], [x, stop.bottom]);
    } else {
      points.push([x, stop.y]);
    }
    const next = stops[i + 1];
    if (next) {
      points.push([x - side * swing, ((stop.isLasting ? stop.bottom : stop.y) + (next.isLasting ? next.top : next.y)) / 2]);
    }
  });
  points.push([x + swing * 0.8, end]);

  fit(thread, block);
  const d = smooth(points);
  const line = draw("path", { d, stroke: "url(#fil-experience)", "stroke-width": isSmall ? 2.5 : 3 });
  thread.replaceChildren(gradient("fil-experience", { y1: block.clientHeight * 0.8, y2: end }, [0, "gris-moyen"], [1, "gris-moyen", 0]), line);

  const total = line.getTotalLength();
  /** La longueur du fil jusqu'à une hauteur. */
  const lengthTo = (y) => {
    let [from, to] = [0, total];
    for (let i = 0; i < 24; i++) {
      const half = (from + to) / 2;
      [from, to] = line.getPointAtLength(half).y < y ? [half, to] : [from, half];
    }
    return from;
  };

  if (call) {
    const start = lengthTo(first);
    line.setAttribute("stroke-dasharray", `${total - start} ${total}`);
    line.setAttribute("stroke-dashoffset", -start);
    const radius = isSmall ? 7 : 9;
    const count = Math.max(2, Math.round((start - radius - 6) / (isSmall ? 9 : 12)));
    for (let i = 1; i < count; i++) {
      const point = line.getPointAtLength(radius + ((start - radius) * i) / count);
      thread.append(draw("circle", { cx: point.x, cy: point.y, r: isSmall ? 1.8 : 2.4, fill: "var(--bleu)" }));
    }
    thread.append(draw("circle", { cx: x, cy: callY, r: radius, fill: "var(--fond)", stroke: "var(--bleu)", "stroke-width": isSmall ? 2.5 : 3 }));
  }
  for (const stop of stops) {
    if (stop.isLasting) {
      const [from, to] = [lengthTo(stop.top), lengthTo(stop.bottom)];
      thread.append(draw("path", { d, stroke: "var(--bleu)", "stroke-width": isSmall ? 9 : 14, "stroke-dasharray": `${to - from} ${total}`, "stroke-dashoffset": -from }));
    } else {
      const point = line.getPointAtLength(lengthTo(stop.y));
      thread.append(draw("circle", { cx: point.x, cy: point.y, r: isSmall ? 8 : 11, fill: "var(--bleu)", stroke: "var(--fond)", "stroke-width": 4 }));
    }
  }
};

// ---------- compétences : un domaine ouvert à la fois, et un fil de la compétence choisie vers ses projets ----------

const PLUS = ["M3 10H17", "M10 3V17"];

const linkSkills = (block) => {
  const status = document.querySelector("[data-skills-status]");
  const list = block.querySelector(".domaines");
  const thread = block.querySelector(".fil");
  const cards = [...block.querySelectorAll("[data-project]")];
  const skills = [];

  /** Un nom devient un bouton : sans ce script, il reste un simple texte. */
  const button = (place, ...content) => {
    const element = document.createElement("button");
    element.type = "button";
    element.append(...content);
    place.append(element);
    return element;
  };

  const domains = [...block.querySelectorAll("[data-domain]")].map((element, index) => {
    const title = element.querySelector("h3");
    const name = document.createElement("span");
    name.append(...title.childNodes);
    const opener = button(title, name, draw("svg", { viewBox: "0 0 20 20", "aria-hidden": "true" }, ...PLUS.map((d) => draw("path", { d }))));
    opener.setAttribute("aria-controls", element.querySelector(".volet").id);
    const first = skills.length;
    for (const item of element.querySelectorAll("[data-skill]")) {
      const word = item.querySelector(".competence");
      const chooser = button(item, ...word.childNodes);
      word.replaceWith(chooser);
      const projects = item.querySelector(".deplie");
      projects.firstElementChild.prepend(draw("svg", { class: "fil", "aria-hidden": "true" }));
      skills.push({ domain: index, name: chooser.textContent.trim(), proofs: item.dataset.proofs.split(" "), button: chooser, projects });
    }
    return { element, opener, first: skills.length > first ? first : -1 };
  });

  let domain = 0;
  let chosen = domains[0].first;
  /** Sur téléphone, une compétence et un domaine se referment. */
  let isSkillOpen = true;
  let isDomainClosed = false;

  const link = (skill, isAnimated) => {
    fit(thread, block);
    const origin = block.getBoundingClientRect();
    const from = skill.button.getBoundingClientRect();
    const x = from.right - origin.left + 8;
    const y = from.top - origin.top + from.height / 2;
    const bend = Math.max(x + 24, list.clientWidth + 6);
    const lines = cards.filter((card) => skill.proofs.includes(card.dataset.project)).map((card) => {
      const box = card.getBoundingClientRect();
      const [toX, toY] = [box.left - origin.left - 10, box.top - origin.top + box.height / 2];
      const [width, height] = [toX - bend, toY - y];
      const slack = Math.min(30, 10 + Math.abs(height) * 0.1);
      const points = [
        [x, y],
        [(x + bend) / 2, y + slack * 0.55],
        [bend, y + height * 0.07 + slack * 0.6],
        [bend + width * 0.46, y + height * 0.56 + slack * 0.3],
        [bend + width * 0.8, toY + slack * 0.25],
        [toX, toY],
      ];
      return [
        draw("path", { d: smooth(points), pathLength: 1, stroke: "var(--bleu)", "stroke-width": 4 }),
        draw("circle", { cx: toX, cy: toY, r: 7, fill: "var(--bleu)" }),
      ];
    });
    thread.replaceChildren(...lines.flat());
    if (isAnimated && !calm.matches) {
      lines.forEach(([path, end], i) => {
        path.setAttribute("stroke-dasharray", "1 1");
        const drawing = { duration: 520, delay: i * 70, easing: "cubic-bezier(.4, .1, .2, 1)", fill: "backwards" };
        path.animate([{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], drawing).onfinish = () => path.removeAttribute("stroke-dasharray");
        end.animate([{ opacity: 0 }, { opacity: 0, offset: 0.9 }, { opacity: 1 }], { duration: 520 + i * 70, fill: "backwards" });
      });
    }
  };

  /** Sur téléphone, le fil descend de la compétence vers les projets écrits dessous. */
  const linkBelow = ({ projects }) => {
    const box = projects.firstElementChild;
    const below = box.querySelector(".fil");
    const origin = box.getBoundingClientRect().top;
    fit(below, box);
    below.replaceChildren(
      ...[...box.querySelectorAll("li")].map((item) => {
        const y = item.getBoundingClientRect().top - origin + 22;
        return draw("path", { d: `M12 -6C10 ${y * 0.7} 12 ${y} 34 ${y}` });
      }),
    );
  };

  const show = (isAnimated) => {
    const isSmall = small.matches;
    const skill = skills[chosen];
    domains.forEach(({ element, opener }, i) => {
      const isOpen = i === domain && !(isSmall && isDomainClosed);
      element.classList.toggle("ouvert", isOpen);
      opener.setAttribute("aria-expanded", isOpen);
    });
    const ofDomain = new Set(skills.filter((candidate) => candidate.domain === domain).flatMap(({ proofs }) => proofs));
    for (const card of cards) {
      card.hidden = !ofDomain.has(card.dataset.project);
      card.classList.toggle("preuve--eteinte", !skill?.proofs.includes(card.dataset.project));
    }
    skills.forEach((candidate, i) => {
      const isChosen = i === chosen && (isSkillOpen || !isSmall);
      candidate.button.setAttribute("aria-pressed", isChosen);
      if (isSmall) {
        candidate.button.setAttribute("aria-expanded", isChosen);
      } else {
        candidate.button.removeAttribute("aria-expanded");
      }
      candidate.projects.classList.toggle("la", isChosen);
    });
    thread.replaceChildren();
    if (skill && isSmall) {
      linkBelow(skill);
    } else if (skill) {
      link(skill, isAnimated);
    }
  };

  const announce = () => {
    const skill = skills[chosen];
    if (isSkillOpen && skill) {
      const names = [...skill.projects.querySelectorAll("b")].map((project) => project.textContent);
      status.textContent = `${skill.name}${document.documentElement.lang === "fr" ? "\u00a0" : ""}: ${names.join(", ")}`;
    }
  };

  domains.forEach(({ opener, first }, i) =>
    opener.addEventListener("click", () => {
      isDomainClosed = small.matches && i === domain ? !isDomainClosed : false;
      if (i !== domain) {
        domain = i;
        chosen = first;
        isSkillOpen = !small.matches;
      }
      show(true);
      announce();
      const { top } = opener.getBoundingClientRect();
      if (small.matches && !isDomainClosed && (top < 0 || top > innerHeight * 0.7)) {
        opener.scrollIntoView({ block: "start", behavior: calm.matches ? "auto" : "smooth" });
      }
    }),
  );
  skills.forEach(({ button: chooser }, i) =>
    chooser.addEventListener("click", () => {
      isSkillOpen = small.matches && i === chosen ? !isSkillOpen : true;
      chosen = i;
      show(true);
      announce();
    }),
  );

  list.style.setProperty("--domaines", domains.length);
  block.classList.add("preuves--vives");
  for (const hidden of document.querySelectorAll("[data-help], [data-proofs]")) {
    hidden.hidden = false;
  }
  return () => show(false);
};

// ---------- tout se trace de nouveau quand la page change de largeur ----------

const traces = [];
const follow = (selector, trace) => {
  const block = document.querySelector(selector);
  if (block) {
    traces.push(() => trace(block));
  }
};
follow("[data-opening]", traceOpening);
follow("[data-career=education]", traceEducation);
follow("[data-career=experience]", traceExperience);
const skillsBlock = document.querySelector("[data-skills]");
if (skillsBlock) {
  traces.push(linkSkills(skillsBlock));
}

const traceAll = () => traces.forEach((trace) => trace());
traceAll();
document.fonts.ready.then(traceAll);
let waiting = 0;
new ResizeObserver(() => {
  cancelAnimationFrame(waiting);
  waiting = requestAnimationFrame(traceAll);
}).observe(document.getElementById("contenu"));
