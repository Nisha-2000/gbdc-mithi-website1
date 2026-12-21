
require("dotenv").config();

const Database = require("better-sqlite3");
const { createClient } = require("@libsql/client");
const path = require("path");
const fs = require("fs");

// 1. Locate the existing database
const dbPath = path.join(__dirname, "data.db");

if (!fs.existsSync(dbPath)) {
    throw new Error("Local data.db file not found: " + dbPath);
}

console.log("Local database:", dbPath);

// 2. Connect to local SQLite
const localDB = new Database(dbPath, {
    readonly: true
});

// 3. Connect to Turso
if (!process.env.TURSO_DATABASE_URL ||
    !process.env.TURSO_AUTH_TOKEN) {
    throw new Error("Turso environment variables are missing.");
}

const remoteDB = createClient({
    url: process.env.TURSO_DATABASE_URL,
    authToken: process.env.TURSO_AUTH_TOKEN
});

// 4. Tables to migrate
const tables = [
    "notifications",
    "faculty",
    "achievements",
    "labs",
    "slides",
    "messages",
    "admins",
    "honours",
    "gallery",
    "principals",
    "alumni"
];

async function migrate() {
    try {
        console.log("\nConnecting to Turso...");

        await remoteDB.execute("SELECT 1");

        console.log("Turso connection successful!\n");

        // Create missing tables in Turso

await remoteDB.execute(`
    CREATE TABLE IF NOT EXISTS principals (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        qualification TEXT,
        start_year TEXT,
        end_year TEXT,
        photo TEXT,
        display_order INTEGER DEFAULT 0,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
`);

await remoteDB.execute(`
    CREATE TABLE IF NOT EXISTS alumni (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        degree TEXT,
        passing_year TEXT,
        designation TEXT,
        organization TEXT,
        story TEXT NOT NULL,
        photo TEXT,
        display_order INTEGER DEFAULT 0,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
`);

console.log("Principals and alumni tables are ready!\n");

        for (const table of tables) {

            console.log("--------------------------------");
            console.log("Processing:", table);

            // Check local table
            const exists = localDB.prepare(`
                SELECT name FROM sqlite_master
                WHERE type = 'table' AND name = ?
            `).get(table);

            if (!exists) {
                console.log("Local table does not exist!");
                continue;
            }

            // Fetch existing records
            const rows = localDB
                .prepare(`SELECT * FROM "${table}"`)
                .all();

            console.log("Local records:", rows.length);

            if (rows.length === 0) {
                console.log("No records to transfer.");
                continue;
            }

            const columns = Object.keys(rows[0]);

            const placeholders = columns.map(() => "?").join(", ");

            const sql = `
                INSERT OR REPLACE INTO "${table}"
                (${columns.map(c => `"${c}"`).join(", ")})
                VALUES (${placeholders})
            `;

            // Transfer records in batches
            for (let i = 0; i < rows.length; i += 100) {

                const chunk = rows.slice(i, i + 100);

                const statements = chunk.map(row => ({
                    sql,
                    args: columns.map(column => row[column])
                }));

                await remoteDB.batch(statements, "write");
            }

            // Verify remote record count
            const remoteCount = await remoteDB.execute(
                `SELECT COUNT(*) AS total FROM "${table}"`
            );

            console.log(
                "Remote records:",
                Number(remoteCount.rows[0].total)
            );

            console.log("Transfer completed:", table);
        }

        console.log("\n================================");
        console.log("MIGRATION PROCESS FINISHED");
        console.log("================================");

    } catch (error) {

        console.error("\nMIGRATION ERROR:");
        console.error(error);

        process.exitCode = 1;

    } finally {

        localDB.close();
        await remoteDB.close();

    }
}

migrate();
