import { type Page, expect } from "@playwright/test";
import { call, draw, pdf, project, send } from "./admin.ts";

// Un site d'essai rempli de contenus inventés. À n'utiliser qu'avec « withAccount » : le site n'est qu'à un test à la fois.

type Named = { id: string; name: { fr: string; en: string } };
type Domain = Named & { formula: string; skills: { id: string }[] };

const text = (fr: string, en = fr) => ({ fr, en });

/** Du plus récent au plus ancien, avec le rang de leurs catégories. */
export const works = [
  { title: "Carte des vents", english: "Wind map", kinds: [0, 1] },
  { title: "Lecteur de plans", english: "Plan reader", kinds: [1] },
  { title: "Agenda partagé", english: "Shared calendar", kinds: [2] },
  { title: "Courbe des taux", english: "Yield curve", kinds: [3] },
  { title: "Tri de photos", english: "Photo sorting", kinds: [1] },
  { title: "Prévision de ventes", english: "Sales forecast", kinds: [0] },
  { title: "Suivi de colis", english: "Parcel tracking", kinds: [2] },
  { title: "Risque de crédit", english: "Credit risk", kinds: [3, 0] },
  { title: "Moteur de recherche", english: "Search engine", kinds: [2] },
  { title: "Détection de pannes", english: "Fault detection", kinds: [0] },
  { title: "Notes de cours", english: "Lecture notes", kinds: [2] },
] as const;

const milestones = [
  ["INTERNSHIP", text("Stage en données", "Data internship"), "Atelier Nord", "2026-05", "2026-08", text("Un tableau de bord suivi chaque matin par quarante personnes.", "A dashboard followed every morning by forty people.")],
  ["HACKATHON", text("Nuit du code", "Code night"), "Ville du Nord", "2025-11", "", text("Une application livrée au matin.", "An application delivered by morning.")],
  ["INTERNSHIP", text("Stage de découverte", "First internship"), "Atelier Sud", "2025-01", "2025-02", text("Deux mois auprès d’une équipe.", "Two months with a team.")],
  ["EDUCATION", text("Quatrième année", "Fourth year"), "École du Nord", "2026-09", "", text("Spécialité données", "Majoring in data")],
  ["EDUCATION", text("Première année", "First year"), "École du Sud", "2023-09", "2024-06", text("Sciences", "Science")],
] as const;

/** Vide le site de ses articles, de ses projets, de son profil et de ses images. */
export async function emptySite(page: Page): Promise<void> {
  const each = async (path: string) => {
    for (const { id } of (await call<{ id: string }[]>(page, path)).body) {
      expect((await call(page, `${path}/${id}/delete`, {})).status, path).toBe(204);
    }
  };
  await each("/api/articles");
  await each("/api/projects");
  await each("/api/milestones");
  const domains = (await call<Domain[]>(page, "/api/domains")).body;
  for (const { id } of domains.flatMap(({ skills }) => skills)) {
    await call(page, `/api/skills/${id}/delete`, {});
  }
  await call(page, "/api/domains", { domains: [] });
  await each("/api/images");
}

async function add<T>(page: Page, path: string, body: object): Promise<T> {
  const answer = await call<T>(page, path, body);
  expect(answer.status, `${path} : ${JSON.stringify(answer.body)}`).toBeLessThan(300);
  return answer.body;
}

/** Met en ligne un projet inventé. */
async function publish(page: Page, title: object, phrase: object, more: object, homePlace = 0) {
  const created = await add<typeof project>(page, "/api/projects", { content: { ...project.content, title, phrase, views: [], ...more }, homePlace });
  await add(page, `/api/projects/${created.id}/publish`, { version: created.version });
  return created;
}

/** Complète le site jusqu'à ce nombre de projets, plus anciens que ceux de « fillSite ». */
export async function addOlderProjects(page: Page, count: number): Promise<string[]> {
  const kinds = (await call<Named[]>(page, "/api/categories")).body;
  const titles = Array.from({ length: count - works.length }, (_, i) => `Projet ancien ${i + 1}`);
  for (const [i, title] of titles.entries()) {
    const month = `${2024 - Math.floor(i / 12)}-${String(12 - (i % 12)).padStart(2, "0")}`;
    await publish(page, text(title), text(`Une phrase inventée pour « ${title} ».`), { categories: [kinds[i % kinds.length]!.id], month, image: null });
  }
  return titles;
}

/** Onze projets, deux domaines avec leurs compétences, un parcours et un CV. */
export async function fillSite(page: Page, picture?: Buffer): Promise<{ french: string; english: string }[]> {
  await emptySite(page);
  const added = <T>(path: string, body: object) => add<T>(page, path, body);
  const image = (await send<{ id: string }>(page, "/api/images", "essai.png", picture ?? (await draw(page, { width: 1600, height: 1000, type: "image/png", corner: "#1f4fd8", rest: "#b9c8f2" })))).body.id;
  await added(`/api/images/${image}/description`, { french: "Deux couleurs.", english: "Two colours." });
  await send(page, "/api/cv", "cv-essai.pdf", pdf());

  const kinds = (await call<Named[]>(page, "/api/categories")).body;
  const online: { id: string; addresses: { french: string; english: string } }[] = [];
  for (const [i, work] of works.entries()) {
    const more = {
      categories: work.kinds.map((kind) => kinds[kind]!.id),
      month: `2026-${String(works.length - i).padStart(2, "0")}`,
      image: i % 3 ? null : image,
    };
    const phrase = text(`Une phrase inventée pour « ${work.title} ».`, `An invented sentence for “${work.english}”.`);
    online.push(await publish(page, text(work.title, work.english), phrase, more, i < 2 ? i + 1 : 0));
  }

  const domains = await added<Domain[]>("/api/domains", {
    domains: [
      { name: text("Données et statistiques", "Data and statistics"), formula: "x̄ ± σ" },
      { name: text("Vision et langage", "Vision and language"), formula: "y = f(x)" },
      { name: text("Domaine sans compétence", "Domain without a skill"), formula: "" },
    ],
  });
  const skills: [number, string, string, number[]][] = [
    [0, "Python", "Python", [0, 5, 7]],
    [0, "SQL", "SQL", [5]],
    [0, "Séries temporelles", "Time series", []],
    [0, "Statistiques", "Statistics", []],
    [1, "Vision", "Computer vision", [1, 4]],
    [1, "Traduction", "Translation", []],
  ];
  for (const [place, [domain, french, english, used]] of skills.entries()) {
    await added("/api/skills", { domain: domains[domain]!.id, name: text(french, english), projects: used.map((i) => online[i]!.id), place });
  }
  for (const [kind, title, organisation, start, end, description] of milestones) {
    await added("/api/milestones", { kind, title, description, organisation, city: "Ville", start, end, online: true });
  }
  return online.map(({ addresses }) => addresses);
}
