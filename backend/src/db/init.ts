import fs from "node:fs";
import path from "node:path";
import sql from "mssql";
import { config } from "../config.js";

async function init() {
  if (!config.sql.server || !config.sql.database || !config.sql.user || !config.sql.password) {
    throw new Error("Configure AZURE_SQL_SERVER, AZURE_SQL_DATABASE, AZURE_SQL_USER and AZURE_SQL_PASSWORD");
  }
  const pool = await sql.connect({
    server: config.sql.server,
    database: config.sql.database,
    user: config.sql.user,
    password: config.sql.password,
    options: { encrypt: true, trustServerCertificate: false }
  });
  const databaseDir = path.resolve(process.cwd(), "../database");
  for (const file of ["schema.sql", "seed.sql"]) {
    const sqlText = fs.readFileSync(path.join(databaseDir, file), "utf8");
    for (const batch of sqlText.split(";").map(v => v.trim()).filter(Boolean)) {
      await pool.request().query(batch);
    }
  }
  await pool.close();
  console.log("Azure SQL initialized");
}

init().catch(error => { console.error(error.message); process.exit(1); });
