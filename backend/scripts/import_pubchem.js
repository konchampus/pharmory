import fs from "node:fs";
import path from "node:path";
import dotenv from "dotenv";
import { createPool } from "mysql2/promise";

dotenv.config();

const pool = createPool({
  host: process.env.DB_HOST || "localhost",
  port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER || "root",
  password: process.env.DB_PASSWORD || "",
  database: process.env.DB_NAME || "pharmory",
});

function resolveInputJson() {
  const envPath = process.env.PUBCHEM_JSON;
  if (envPath && fs.existsSync(envPath)) return envPath;
  const candidates = [
    path.join(process.cwd(), "data", "PubChem_compound_cache_OX6eAQE0ZIhTpuy_bselmVfu8I7-PKqo0I2x5Muco-XLhZ8.json"),
    path.join(process.cwd(), "..", "PubChem_compound_cache_OX6eAQE0ZIhTpuy_bselmVfu8I7_PKqo0I2x5Muco.json"),
    path.join(process.cwd(), "..", "PubChem_compound_cache_OX6eAQE0ZIhTpuy_bselmVfu8I7-PKqo0I2x5Muco.json"),
  ];
  for (const p of candidates) if (fs.existsSync(p)) return p;
  throw new Error("PubChem JSON file not found. Set PUBCHEM_JSON in .env to absolute path.");
}

const INPUT_JSON = resolveInputJson();

async function upsertCompound({
  cid,
  name,
  molecular_formula,
  molecular_weight,
  synonyms,
  description,
  image_url,
  ext,
}) {
  const [result] = await pool.query(
    `INSERT INTO compounds (cid, name, molecular_formula, molecular_weight, synonyms, description, image_url, ext)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE name=VALUES(name), molecular_formula=VALUES(molecular_formula), molecular_weight=VALUES(molecular_weight), synonyms=VALUES(synonyms), description=VALUES(description), image_url=VALUES(image_url), ext=VALUES(ext)`,
    [
      cid,
      name,
      molecular_formula,
      molecular_weight,
      synonyms ? JSON.stringify(synonyms) : null,
      description || null,
      image_url || null,
      ext ? JSON.stringify(ext) : null,
    ]
  );
  const insertId = result.insertId;
  const [rows] = await pool.query("SELECT id FROM compounds WHERE cid = ?", [cid]);
  return rows[0]?.id || insertId;
}

async function insertPrices(compoundId) {
  await pool.query("DELETE FROM prices WHERE compound_id = ?", [compoundId]);
  await pool.query("INSERT INTO prices (compound_id, pack_grams, price_usd) VALUES (?, ?, ?), (?, ?, ?)", [
    compoundId,
    1,
    49.0,
    compoundId,
    5,
    179.0,
  ]);
}

async function main() {
  const raw = fs.readFileSync(INPUT_JSON, "utf8");
  const json = JSON.parse(raw);
  const compounds = Array.isArray(json) ? json : json.compounds || [];
  const subset = compounds.slice(0, 20);

  for (const item of subset) {
    const cid = item.CID || item.cid;
    const name = item.cmpdname || item.iupacname || item.IUPACName || item.name || `CID ${cid}`;
    const molecular_formula = item.MolecularFormula || item.molecular_formula || null;
    const molecular_weight = item.MolecularWeight || item.molecular_weight || null;
    const synonyms = item.Synonyms || item.synonyms || null;
    const description = item.Description || item.description || null;
    const image_url = process.env.PUBLIC_IMAGE_BASE_URL
      ? `${process.env.PUBLIC_IMAGE_BASE_URL}/${cid}.png`
      : item.image_url || null;
    const ext = item;

    const id = await upsertCompound({
      cid,
      name,
      molecular_formula,
      molecular_weight,
      synonyms,
      description,
      image_url,
      ext,
    });
    await insertPrices(id);
    console.log(`Imported CID ${cid} -> id ${id}`);
  }
  console.log("Import finished");
  process.exit(0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});


