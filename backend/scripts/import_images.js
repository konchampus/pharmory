import fs from "node:fs";
import path from "node:path";
import unzipper from "unzipper";

async function main() {
  const zipPath = process.argv[2];
  if (!zipPath || !fs.existsSync(zipPath)) {
    console.error("Provide path to ZIP with images");
    process.exit(1);
  }
  const outDir = path.join(process.cwd(), "public", "images");
  fs.mkdirSync(outDir, { recursive: true });

  const directory = await unzipper.Open.file(zipPath);
  for (const entry of directory.files) {
    if (entry.type !== "File") continue;
    const name = path.basename(entry.path);
    
    const match = name.match(/(\d+)\.(png|jpg|jpeg|webp)$/i) || name.match(/CID[_-](\d+)\.(png|jpg|jpeg|webp)$/i);
    if (!match) continue;
    const cid = match[1];
    const target = path.join(outDir, `${cid}.png`);
    const readStream = entry.stream();
    const writeStream = fs.createWriteStream(target);
    await new Promise((resolve, reject) => {
      readStream.pipe(writeStream);
      writeStream.on("finish", resolve);
      writeStream.on("error", reject);
    });
    console.log(`Extracted CID ${cid} -> ${target}`);
  }
  console.log("Images import done");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});


