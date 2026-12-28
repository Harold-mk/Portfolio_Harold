import { spawnSync } from "node:child_process";
import { readdirSync, statSync } from "node:fs";
import { deflateSync } from "node:zlib";
import { type Page, expect, test } from "@playwright/test";
import { admin, call, draw, send, signInForReal, withAccount } from "./admin.ts";

// Le vrai libvips, dans la vraie image du site. Ces tests vérifient le serveur, pas le navigateur : un seul moteur suffit.
test.describe.configure({ timeout: 150_000 });

interface Sent {
  picture: { small: string; large: string; width: number; height: number };
}

/** La couleur d'un point de l'image rangée. `x` et `y` vont de 0 à 1. */
async function colorAt(page: Page, address: string, x: number, y: number): Promise<number[]> {
  return page.evaluate(
    async ([source, left, top]) => {
      const image = Object.assign(new Image(), { src: source });
      await image.decode();
      const canvas = Object.assign(document.createElement("canvas"), { width: image.naturalWidth, height: image.naturalHeight });
      const context = canvas.getContext("2d")!;
      context.drawImage(image, 0, 0);
      return [...context.getImageData(image.naturalWidth * left, image.naturalHeight * top, 1, 1).data].slice(0, 3);
    },
    [address, x, y] as const,
  );
}

function expectColor(actual: number[], expected: number[]): void {
  actual.forEach((value, i) => expect(Math.abs(value - expected[i]!), `${actual} au lieu de ${expected}`).toBeLessThanOrEqual(8));
}

async function download(page: Page, address: string): Promise<Buffer> {
  const encoded = await page.evaluate(async (path) => {
    const bytes = new Uint8Array(await (await fetch(path)).arrayBuffer());
    let text = "";
    bytes.forEach((byte) => (text += String.fromCharCode(byte)));
    return btoa(text);
  }, address);
  return Buffer.from(encoded, "base64");
}

/** Les parties d'un fichier WebP : l'image, et tout ce qui l'accompagne. */
function partsOf(webp: Buffer): string[] {
  const parts: string[] = [];
  for (let at = 12; at < webp.length; ) {
    parts.push(webp.toString("latin1", at, at + 4));
    const size = webp.readUInt32LE(at + 4);
    at += 8 + size + (size % 2);
  }
  return parts;
}

/** Ajoute à un JPG ce qu'un téléphone y écrit : la marque, la date, le lieu et le sens de la photo. */
function asPhone(jpeg: Buffer): Buffer {
  const text = (value: string) => Buffer.from(`${value}\0`, "latin1");
  const make = text("Telephone-essai");
  const date = text("2026:12:25 10:00:00");
  const degrees = Buffer.alloc(24);
  [48, 1, 51, 1, 30, 1].forEach((value, i) => degrees.writeUInt32LE(value, i * 4));
  const ascii = 2;
  const short = 3;
  const long = 4;
  const rational = 5;
  const start = 8 + 2 + 4 * 12 + 4;
  const place = start + make.length + date.length;
  const entry = (tag: number, type: number, count: number, value: number) => {
    const bytes = Buffer.alloc(12);
    bytes.writeUInt16LE(tag, 0);
    bytes.writeUInt16LE(type, 2);
    bytes.writeUInt32LE(count, 4);
    bytes.writeUInt32LE(value, 8);
    return bytes;
  };
  const count = (entries: number) => Buffer.from([entries, 0]);
  const end = Buffer.alloc(4);
  const north = entry(1, ascii, 2, "N".charCodeAt(0));
  const tiff = Buffer.concat([
    Buffer.from([0x49, 0x49, 42, 0, 8, 0, 0, 0]),
    count(4),
    entry(0x010f, ascii, make.length, start),
    entry(0x0112, short, 1, 6),
    entry(0x0132, ascii, date.length, start + make.length),
    entry(0x8825, long, 1, place),
    end,
    make,
    date,
    count(2),
    north,
    entry(2, rational, 3, place + 2 + 2 * 12 + 4),
    end,
    degrees,
  ]);
  const content = Buffer.concat([Buffer.from("Exif\0\0", "latin1"), tiff]);
  const head = Buffer.from([0xff, 0xe1, 0, 0]);
  head.writeUInt16BE(content.length + 2, 2);
  return Buffer.concat([jpeg.subarray(0, 2), head, content, jpeg.subarray(2)]);
}

/** Un PNG d'une seule couleur, écrit à la main : il peut annoncer n'importe quelle taille. */
function plainPng(width: number, height: number): Buffer {
  const table = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  const chunk = (type: string, data: Buffer) => {
    const body = Buffer.concat([Buffer.from(type, "latin1"), data]);
    let crc = 0xffffffff;
    for (const byte of body) crc = table[(crc ^ byte) & 0xff]! ^ (crc >>> 8);
    const size = Buffer.alloc(4);
    size.writeUInt32BE(data.length);
    const check = Buffer.alloc(4);
    check.writeUInt32BE((crc ^ 0xffffffff) >>> 0);
    return Buffer.concat([size, body, check]);
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.set([8, 2, 0, 0, 0], 8);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10]),
    chunk("IHDR", header),
    chunk("IDAT", deflateSync(Buffer.alloc((width * 3 + 1) * height, 0), { level: 1 })),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

const RED = [255, 0, 0];
const BLUE = [0, 0, 255];

test("A-05, SEC-15 : une photo de téléphone ressort droite, sans lieu, ni date, ni appareil", async ({ page }) => {
  await withAccount(async () => {
    await signInForReal(page);
    const photo = asPhone(await draw(page, { width: 1200, height: 600, type: "image/jpeg", corner: "red", rest: "blue" }));
    expect(photo.includes("Telephone-essai")).toBe(true);
    const { status, body } = await send<Sent>(page, "/api/images", "IMG_0001.JPG", photo);
    expect(status).toBe(200);
    // Le téléphone était tenu debout : la photo est plus haute que large, et le coin rouge passe à droite.
    expect(body.picture).toMatchObject({ width: 600, height: 1200 });
    expectColor(await colorAt(page, body.picture.large, 0.75, 0.25), RED);
    expectColor(await colorAt(page, body.picture.large, 0.25, 0.25), BLUE);
    for (const address of [body.picture.small, body.picture.large]) {
      const kept = await download(page, address);
      expect(partsOf(kept).filter((part) => !["VP8 ", "VP8L"].includes(part))).toEqual([]);
      expect(kept.includes("Telephone-essai") || kept.includes("2026:12:25")).toBe(false);
    }
  });
});

test("A-05 : un JPG, un PNG et un WebP sont acceptés, et les couleurs d'un écran récent restent justes", async ({ page }) => {
  await withAccount(async () => {
    await signInForReal(page);
    for (const type of ["image/jpeg", "image/png", "image/webp"]) {
      const image = await draw(page, { width: 700, height: 500, type, corner: "red", rest: "blue" });
      const { status, body } = await send<Sent>(page, "/api/images", `essai.${type.slice(6)}`, image);
      expect(status, type).toBe(200);
      expect(body.picture, type).toMatchObject({ width: 700, height: 500 });
      expectColor(await colorAt(page, body.picture.large, 0.25, 0.25), RED);
      expectColor(await colorAt(page, body.picture.large, 0.75, 0.75), BLUE);
    }

    // Les mêmes nombres donnent une autre couleur dans l'espace « Display P3 » : le site les convertit.
    const green = "color(display-p3 0.35 0.65 0.35)";
    const wide = await draw(page, { width: 400, height: 400, type: "image/png", colorSpace: "display-p3", corner: green, rest: green });
    expect(wide.includes("iCCP")).toBe(true);
    const expected = await page.evaluate((color) => {
      const context = document.createElement("canvas").getContext("2d")!;
      context.fillStyle = color;
      context.fillRect(0, 0, 1, 1);
      return [...context.getImageData(0, 0, 1, 1).data].slice(0, 3);
    }, green);
    expect(Math.abs(expected[0]! - 0.35 * 255), "les deux espaces doivent différer").toBeGreaterThan(12);
    const { body } = await send<Sent>(page, "/api/images", "ecran-recent.png", wide);
    expectColor(await colorAt(page, body.picture.large, 0.5, 0.5), expected);
  });
});

test("SEC-14, SEC-15 : 40 millions de pixels passent, un de plus est refusé, comme une image abîmée ou un programme", async ({ page }) => {
  await withAccount(async () => {
    await signInForReal(page);
    const refusal = async (name: string, content: Buffer) => (await send<{ problem: string }>(page, "/api/images", name, content)).body.problem;
    const large = await send<Sent>(page, "/api/images", "grande.png", plainPng(8000, 5000));
    expect(large.status).toBe(200);
    expect(large.body.picture).toMatchObject({ width: 2400, height: 1500 });
    expect(await refusal("geante.png", plainPng(8001, 5000))).toBe("TOO_MANY_PIXELS");
    const whole = await draw(page, { width: 900, height: 900, type: "image/jpeg", corner: "red", rest: "blue" });
    expect(await refusal("coupee.jpg", whole.subarray(0, whole.length / 2))).toBe("BROKEN_IMAGE");
    expect(await refusal("programme.jpg", Buffer.from("#!/bin/sh\necho lancé\n"))).toBe("NOT_AN_IMAGE");
    // Le site répond toujours, et sa page aussi.
    expect((await call(page, "/api/images")).status).toBe(200);
  });
});

test("SEC-17 : les fichiers ont un nom choisi par le site, et rien ne se lance dans leur dossier", async ({ page }) => {
  await withAccount(async () => {
    await signInForReal(page);
    const image = await draw(page, { width: 1000, height: 500, type: "image/png", corner: "red", rest: "blue" });
    // Un nom qui n'annonce pas une image est refusé. Un nom piégé qui en annonce une n'est qu'un texte.
    expect((await send(page, "/api/images", "../../programme.sh", image)).status).toBe(422);
    expect((await send(page, "/api/images", "../../programme.sh.png", image)).status).toBe(200);
    const files = readdirSync("/files");
    expect(files.length).toBeGreaterThan(1);
    for (const file of files) {
      expect(file).toMatch(/^[0-9a-f]{32}(-\d+\.webp|\.pdf|\.jpg)$/);
      const path = `/files/${file}`;
      expect(statSync(path).mode & 0o777, file).toBe(0o600);
      expect((spawnSync(path).error as NodeJS.ErrnoException | undefined)?.code, file).toBe("EACCES");
    }
    // Et le navigateur ne prend jamais une image pour une page ou un script.
    const { headers } = await call(page, "/api/images").then(({ body }) => call(page, (body as Sent[])[0]!.picture.small));
    expect(headers["content-type"]).toBe("image/webp");
    expect(headers["x-content-type-options"]).toBe("nosniff");
    expect((await page.request.get(`${admin}/files/${files[0]}`)).status()).toBe(404);
  });
});
