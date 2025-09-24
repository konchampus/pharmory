import dotenv from "dotenv";
import { createPool } from "mysql2/promise";

dotenv.config();

const pool = createPool({
  host: process.env.DB_HOST || "localhost",
  port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER || "root",
  password: process.env.DB_PASSWORD || "",
  multipleStatements: true,
});

const schemaSql = `
CREATE DATABASE IF NOT EXISTS \`${process.env.DB_NAME || "pharmory"}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE \`${process.env.DB_NAME || "pharmory"}\`;

CREATE TABLE IF NOT EXISTS compounds (
  id INT AUTO_INCREMENT PRIMARY KEY,
  cid INT NOT NULL,
  name VARCHAR(255) NOT NULL,
  molecular_formula VARCHAR(255) NULL,
  molecular_weight DECIMAL(12,6) NULL,
  synonyms TEXT NULL,
  description TEXT NULL,
  image_url VARCHAR(1024) NULL,
  ext JSON NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uniq_cid (cid)
);

CREATE TABLE IF NOT EXISTS prices (
  id INT AUTO_INCREMENT PRIMARY KEY,
  compound_id INT NOT NULL,
  pack_grams DECIMAL(10,3) NOT NULL,
  price_usd DECIMAL(10,2) NOT NULL,
  FOREIGN KEY (compound_id) REFERENCES compounds(id) ON DELETE CASCADE,
  KEY idx_compound_id (compound_id)
);
`;

async function main() {
  await pool.query(schemaSql);
  console.log("Database created (if not exists) and schema migrated");
  process.exit(0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});


