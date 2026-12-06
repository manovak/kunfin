// npm run db:migrate: brings the database at DATABASE_URL up to date (db/migrations), as the server does on start.
import { migrate } from "../lib/db/migrate.ts";

const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is not set (.env.local)");
const ran = await migrate(url);
console.log(ran.length ? `Ran ${ran.join(", ")}` : "Already up to date");
