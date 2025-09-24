import fs from "node:fs";
import path from "node:path";

async function main() {
  const srcDir = process.argv[2];
  if (!srcDir || !fs.existsSync(srcDir) || !fs.statSync(srcDir).isDirectory()) {
    console.error("Provide path to directory with images");
    process.exit(1);
  }
  const outDir = path.join(process.cwd(), "public", "images");
  fs.mkdirSync(outDir, { recursive: true });

  const files = fs.readdirSync(srcDir);
  let count = 0;
  for (const fname of files) {
    const lower = fname.toLowerCase();
    if (!/(\.png|\.jpg|\.jpeg|\.webp)$/.test(lower)) continue;
    const m = lower.match(/(\d+)/);
    if (!m) continue;
    const cid = m[1];
    const src = path.join(srcDir, fname);
    const dst = path.join(outDir, `${cid}.png`);
    fs.copyFileSync(src, dst);
    count++;
  }
  console.log(`Copied ${count} images to ${outDir}`);
}

main().catch((e) => { console.error(e); process.exit(1); });




