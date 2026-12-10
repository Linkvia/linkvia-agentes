#!/usr/bin/env node
// Busca claves y tokens que se hayan colado en el repo (CLAUDE.md: "sin claves en el repo").
//
//   node scripts/buscar-claves.mjs            revisa los archivos del repo (lo que corre el CI)
//   node scripts/buscar-claves.mjs --historia revisa también todo lo que se agregó en la historia
//
// Busca las formas conocidas de las claves que usa Linkvia o que podrían usarse (Anthropic,
// Mercado Pago, Resend, Twilio, GitHub, npm, AWS, Google, Cloudflare, Slack, Stripe y claves
// privadas). No busca "cualquier texto largo": eso da falsas alarmas con los datos de prueba.
// Si un texto de verdad no es una clave (por ejemplo, un ejemplo de la documentación con el
// formato completo), se marca en esa misma línea con `claves:permitido`.
//
// Sin dependencias: usa solo git y Node. Corta con código 1 si encuentra algo, y no muestra la
// clave completa (para no volver a dejarla en los registros del CI).

import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

/** Las formas de las claves. Cada una con un nombre para saber qué rotar. */
export const PATTERNS = [
  ["Anthropic", /sk-ant-[A-Za-z0-9_-]{20,}/],
  ["AWS (clave de acceso)", /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/],
  ["GitHub", /\bgh[pousr]_[A-Za-z0-9]{36,}\b/],
  ["GitHub (token fino)", /\bgithub_pat_[A-Za-z0-9_]{40,}\b/],
  ["Mercado Pago", /\b(?:APP_USR|TEST)-\d{6,}-\d{6}-[a-f0-9]{32}-\d{6,}\b/],
  ["Resend", /\bre_[A-Za-z0-9]{8}_[A-Za-z0-9]{20,}\b/],
  ["Twilio (clave de API)", /\bSK[0-9a-f]{32}\b/],
  ["Google", /\bAIza[0-9A-Za-z_-]{35}\b/],
  ["Slack", /\bxox[abposr]-[A-Za-z0-9-]{10,}/],
  ["npm", /\bnpm_[A-Za-z0-9]{36}\b/],
  ["Cloudflare Turnstile (secreto)", /\b0x4AAAAAAA[A-Za-z0-9_-]{20,}/],
  ["Stripe", /\b[rs]k_live_[A-Za-z0-9]{20,}/],
  ["Clave privada", /-----BEGIN (?:[A-Z]+ )?PRIVATE KEY-----/],
  // Las de Linkvia: la clave de API de un negocio (`lv_`), la de un gestor (`lvg_`), la del bot (`lvb_`) y el secreto del webhook.
  ["Linkvia (clave de API)", /\blv[gb]?_[A-Za-z0-9_-]{32}(?![A-Za-z0-9_-])/],
  ["Linkvia (secreto del webhook)", /\bwhsec_[A-Za-z0-9_-]{32}(?![A-Za-z0-9_-])/],
];

const ALLOWED = "claves:permitido";

/** Las claves que aparecen en un texto: `[nombre, renglón, número de renglón]`. */
export function findSecrets(text) {
  const found = [];
  const lines = text.split("\n");
  lines.forEach((line, i) => {
    if (line.includes(ALLOWED)) return;
    for (const [name, re] of PATTERNS) if (re.test(line)) found.push([name, line, i + 1]);
  });
  return found;
}

/** La clave tapada: los primeros caracteres y nada más. */
function masked(line) {
  for (const [, re] of PATTERNS) {
    const m = line.match(re);
    if (m) return `${m[0].slice(0, 8)}…`;
  }
  return "…";
}

function git(args) {
  return execFileSync("git", args, { encoding: "utf8", maxBuffer: 1024 * 1024 * 1024 });
}

function scanTree() {
  const hits = [];
  for (const file of git(["ls-files", "-z"]).split("\0").filter(Boolean)) {
    // Lo que no es texto (fotos, el lockfile no, que es texto) se saltea.
    if (/\.(png|jpe?g|gif|webp|ico|pdf|mp3|mp4|ogg|wav|woff2?|ttf|zip|gz)$/i.test(file)) continue;
    let text;
    try {
      text = readFileSync(file, "utf8");
    } catch {
      continue; // borrado en la copia de trabajo
    }
    for (const [name, line, n] of findSecrets(text)) hits.push(`${file}:${n}  ${name}  ${masked(line)}`);
  }
  return hits;
}

function scanHistory() {
  const hits = [];
  let commit = "";
  let file = "";
  for (const line of git(["log", "--all", "-p", "--no-color", "--format=commit %H"]).split("\n")) {
    if (line.startsWith("commit ")) commit = line.slice(7, 19);
    else if (line.startsWith("+++ b/")) file = line.slice(6);
    else if (line.startsWith("+") && !line.startsWith("+++")) {
      for (const [name] of findSecrets(line)) hits.push(`${commit} ${file}  ${name}  ${masked(line)}`);
    }
  }
  return hits;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const history = process.argv.includes("--historia");
  const hits = [...scanTree(), ...(history ? scanHistory() : [])];
  if (hits.length > 0) {
    console.error("Hay algo que parece una clave en el repo. Sacala, rotala (ya se considera filtrada) y pasala a una variable de entorno:\n");
    for (const hit of hits) console.error(`  ${hit}`);
    console.error(`\nSi no es una clave de verdad, marcá esa línea con "${ALLOWED}".`);
    process.exit(1);
  }
  console.log(history ? "Sin claves en los archivos ni en la historia." : "Sin claves en los archivos.");
}
