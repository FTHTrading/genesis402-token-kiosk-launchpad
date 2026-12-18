// CLI entrypoint for the automated 1-click x402 provider plugin scaffolder.
import fs from "node:fs";
import path from "node:path";
import { buildProviderFiles } from "../src/lib/scaffold-core.ts";

function parseCliArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith("--")) {
      const k = a.slice(2);
      const v = argv[i + 1] && !argv[i + 1].startsWith("--") ? argv[++i] : "true";
      out[k] = v;
    }
  }
  return out;
}

const args = parseCliArgs(process.argv.slice(2));
if (!args.slug) {
  console.error('Usage: node scripts/scaffold-provider.mjs --slug <slug> --display "<Name>" --origin <https://...> [--topup-path /v1/topup] [--out <dir>]');
  process.exit(1);
}

const files = buildProviderFiles({
  slug: args.slug,
  displayName: args.display || args.slug,
  origin: args.origin,
  topupPath: args["topup-path"] || "/v1/topup",
  networks: args.networks ? args.networks.split(",").map((s) => s.trim()).filter(Boolean) : undefined,
});
const outDir = path.resolve(args.out || path.join("generated", args.slug));
for (const f of files) {
  const target = path.join(outDir, f.path);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, f.content, "utf8");
}
console.log(`Scaffolded ${files.length} files in ${outDir}`);
console.log(`Next: cd ${outDir} && npm install && npm test`);
