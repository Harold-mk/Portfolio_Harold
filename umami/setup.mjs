// Lance setup.sql à chaque démarrage, en une seule fois : tout passe, ou rien ne change.
import { readFileSync } from "node:fs";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../generated/prisma/client.js";

const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });
const steps = readFileSync(new URL("setup.sql", import.meta.url), "utf8").split(/^-- étape .*$/m).slice(1);
await prisma.$transaction(steps.map((step) => prisma.$executeRawUnsafe(step)));
await prisma.$disconnect();
console.log("Base des visites prête.");
