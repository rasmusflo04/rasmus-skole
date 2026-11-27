// Krypterer en bok for GitHub-utgaven av Rasmus skole.
// Bruk: node verktoy/krypter-bok.mjs <bok.json> <boknokkel.json> <ut.bin>
// boknokkel.json ligger i det private repoet rasmus-skole-data: {"k":"<32 byte, base64>"}. Nøkkelen skal aldri inn i dette repoet.
// Filformat: "RSB1" + iv (12 byte) + AES-256-GCM-kryptert JSON.
import { readFileSync, writeFileSync } from "node:fs";
import { webcrypto as crypto } from "node:crypto";
const [inn, nokkelfil, ut] = process.argv.slice(2);
if (!inn || !nokkelfil || !ut) { console.error("Bruk: node verktoy/krypter-bok.mjs <bok.json> <boknokkel.json> <ut.bin>"); process.exit(1); }
const bok = JSON.parse(readFileSync(inn, "utf8"));
if (!bok.id || !Array.isArray(bok.kapitler)) { console.error("Boken mangler id eller kapitler."); process.exit(1); }
const raa = Buffer.from(JSON.parse(readFileSync(nokkelfil, "utf8")).k, "base64");
if (raa.length !== 32) { console.error("Nøkkelen må være 32 byte."); process.exit(1); }
const key = await crypto.subtle.importKey("raw", raa, "AES-GCM", false, ["encrypt"]);
const iv = crypto.getRandomValues(new Uint8Array(12));
const kryptert = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, new TextEncoder().encode(JSON.stringify(bok))));
writeFileSync(ut, Buffer.concat([Buffer.from("RSB1"), Buffer.from(iv), Buffer.from(kryptert)]));
console.log(`${ut}: ${bok.kapitler.length} kapitler, ${kryptert.length + 16} byte`);
