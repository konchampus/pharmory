import express from "express";
import cors from "cors";
import dotenv from "dotenv";
import { createPool } from "mysql2/promise";
import path from "node:path";
import fs from "node:fs";
import session from "express-session";

dotenv.config();

const app = express();
app.use(cors());
app.use(express.json());
app.use(
  session({
    secret: process.env.SESSION_SECRET || "pharmory_secret",
    resave: false,
    saveUninitialized: true,
    cookie: { secure: false },
  })
);

const staticDir = path.join(process.cwd(), "..", "public");
if (fs.existsSync(staticDir)) {
  app.use(express.static(staticDir));
}
app.get("/", (req, res) => res.redirect("/index.html"));

const imagesDir = path.join(process.cwd(), "public", "images");
if (!fs.existsSync(imagesDir)) {
  fs.mkdirSync(imagesDir, { recursive: true });
}
app.use("/images", express.static(imagesDir));

const pool = createPool({
  host: process.env.DB_HOST || "localhost",
  port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER || "root",
  password: process.env.DB_PASSWORD || "",
  database: process.env.DB_NAME || "pharmory",
  connectionLimit: 10,
});

const compoundsById = new Map();

async function preloadCache() {
  const [rows] = await pool.query(
    `SELECT c.*, p.price_usd, p.pack_grams
     FROM compounds c
     LEFT JOIN prices p ON p.compound_id = c.id`
  );
  const byId = new Map();
  for (const row of rows) {
    let ext = null;
    if (row.ext != null) {
      if (typeof row.ext === "string") {
        try { ext = JSON.parse(row.ext); } catch { ext = null; }
      } else if (typeof row.ext === "object") {
        ext = row.ext;
      }
    }
    function pickName(source) {
      if (!source) return null;
      return (
        source.IUPACName || source.iupacname ||
        source.Name || source.name || source.cmpdname ||
        source.RecordTitle || (source.Record && (source.Record.RecordTitle || source.Record.recordtitle)) ||
        null
      );
    }
    function pickFormula(source) {
      if (!source) return null;
      return source.MolecularFormula || source.Formula || source.mf || null;
    }
    function pickWeight(source) {
      if (!source) return null;
      const w = source.MolecularWeight || source.mw || source.ExactMass || source.exactmass || source.Mass || source.mass;
      return w != null ? Number(w) : null;
    }
    function pickSynonyms(source) {
      if (!source) return null;
      return source.Synonyms || source.synonyms || source.cmpdsynonym || null;
    }
    const extName = ext?.cmpdname || pickName(ext);
    const extFormula = pickFormula(ext);
    const extWeight = pickWeight(ext);

    const dbName = row.name;
    const nameFinal = dbName && !/^CID\s+\d+$/i.test(dbName) ? dbName : (extName || dbName);
    const formulaFinal = row.molecular_formula || extFormula || null;
    const weightFinal = row.molecular_weight || extWeight || null;

    let synonymsFinal = null;
    if (row.synonyms != null) {
      if (typeof row.synonyms === "string") {
        try { const parsed = JSON.parse(row.synonyms); if (Array.isArray(parsed)) synonymsFinal = parsed; } catch {}
      } else if (Array.isArray(row.synonyms)) {
        synonymsFinal = row.synonyms;
      }
    }
    if (!synonymsFinal) {
      const s = pickSynonyms(ext);
      if (Array.isArray(s)) synonymsFinal = s; else if (typeof s === "string") synonymsFinal = [s];
    }

    const existing = byId.get(row.id) || {
      id: row.id,
      cid: row.cid,
      name: nameFinal || `CID ${row.cid}`,
      molecular_formula: formulaFinal,
      molecular_weight: weightFinal,
      synonyms: synonymsFinal,
      description: row.description,
      image_url: row.image_url,
      ext,
      prices: [],
    };
    if (row.pack_grams != null) {
      existing.prices.push({ packGrams: row.pack_grams, priceUsd: row.price_usd });
    }
    byId.set(row.id, existing);
  }
  compoundsById.clear();
  for (const [id, value] of byId) compoundsById.set(id, value);
  console.log(`Preloaded ${compoundsById.size} compounds into memory`);
}

app.get("/api/compounds", (req, res) => {
  const list = Array.from(compoundsById.values()).map((c) => ({
    id: c.id,
    cid: c.cid,
    name: c.name,
    molecular_formula: c.molecular_formula,
    molecular_weight: c.molecular_weight,
    image_url: c.image_url,
    prices: c.prices,
  }));
  res.json({ items: list });
});

app.get("/api/compound/:id", (req, res) => {
  const raw = req.params.id;
  const num = Number(raw);
  let found = Number.isFinite(num) ? compoundsById.get(num) : undefined;
  if (!found && Number.isFinite(num)) {
    for (const c of compoundsById.values()) {
      if (c.cid === num) { found = c; break; }
    }
  }
  if (!found) {
    const slug = String(raw).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");
    for (const c of compoundsById.values()) {
      const cslug = String(c.name || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");
      if (cslug === slug) { found = c; break; }
    }
  }
  if (!found) return res.status(404).json({ error: "Not found" });
  res.json(found);
});

app.post("/api/cart/add", (req, res) => {
  const { compoundId, packGrams, quantity } = req.body || {};
  if (!compoundId || !packGrams || !quantity) {
    return res.status(400).json({ ok: false, error: "Invalid payload" });
  }
  if (!req.session.cart) req.session.cart = [];
  req.session.cart.push({ compoundId, packGrams, quantity });
  return res.json({ ok: true, items: req.session.cart });
});

app.get("/api/cart", (req, res) => {
  res.json({ items: req.session.cart || [] });
});

app.post("/api/cart/clear", (req, res) => {
  req.session.cart = [];
  res.json({ ok: true });
});

app.post("/api/cart/remove", (req, res) => {
  const { index } = req.body || {};
  if (typeof index !== "number") return res.status(400).json({ ok: false, error: "Invalid index" });
  if (!req.session.cart) req.session.cart = [];
  if (index < 0 || index >= req.session.cart.length) return res.status(400).json({ ok: false, error: "Out of range" });
  req.session.cart.splice(index, 1);
  res.json({ ok: true, items: req.session.cart });
});

app.post("/api/cart/update", (req, res) => {
  const { index, quantity } = req.body || {};
  if (typeof index !== "number" || typeof quantity !== "number" || quantity < 1) {
    return res.status(400).json({ ok: false, error: "Invalid payload" });
  }
  if (!req.session.cart) req.session.cart = [];
  if (index < 0 || index >= req.session.cart.length) return res.status(400).json({ ok: false, error: "Out of range" });
  req.session.cart[index].quantity = quantity;
  res.json({ ok: true, items: req.session.cart });
});

app.post("/api/order", (req, res) => {
  const { shipping, items } = req.body || {};
  if (!shipping || !Array.isArray(items) || !items.length) return res.status(400).json({ ok: false, error: "Invalid payload" });
  const excluded = ["RU", "BY", "KZ", "CN", "AE"];
  if (excluded.includes((shipping.country || '').toUpperCase())) {
    return res.status(400).json({ ok: false, error: "Destination not available" });
  }
  const orderId = Date.now().toString();
  if (!req.session.orders || typeof req.session.orders !== 'object') req.session.orders = {};
  req.session.orders[orderId] = { id: orderId, shipping, items, status: "pending", createdAt: new Date().toISOString() };
  req.session.cart = [];
  res.json({ ok: true, orderId });
});

app.get("/api/track/:id", (req, res) => {
  const id = req.params.id;
  let order = null;
  if (req.session.orders) {
    if (typeof req.session.orders.get === 'function') {
      order = req.session.orders.get(id);
    } else {
      order = req.session.orders[id];
    }
  }
  if (!order) return res.status(404).json({ error: "Not found" });
  const tracking = {
    id,
    status: order.status || "pending",
    eta: new Date(Date.now() + 7*24*60*60*1000).toISOString(),
    link: `https://track.example.com/${id}`,
  };
  res.json(tracking);
});

const port = Number(process.env.PORT || 4000);
app.listen(port, async () => {
  try {
    await pool.query("SELECT 1");
    await preloadCache();
    console.log(`http://localhost:${port}`);
  } catch (e) {
    console.error("Startup error:", e);
    process.exit(1);
  }
});

export { pool, preloadCache };


