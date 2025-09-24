import dotenv from "dotenv";
import { createPool } from "mysql2/promise";

dotenv.config();

const pool = createPool({
  host: process.env.DB_HOST || "localhost",
  port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER || "root",
  password: process.env.DB_PASSWORD || "",
  database: process.env.DB_NAME || "pharmory",
  multipleStatements: true,
});

async function main() {
  await pool.query("SET FOREIGN_KEY_CHECKS=0;");
  await pool.query("TRUNCATE TABLE prices;");
  await pool.query("TRUNCATE TABLE compounds;");
  await pool.query("SET FOREIGN_KEY_CHECKS=1;");
  console.log("DB tables truncated: compounds, prices");
  process.exit(0);
}

main().catch((e)=>{ console.error(e); process.exit(1); });



