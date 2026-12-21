import { copyToNeon } from "./copy-to-neon";

if (process.argv.slice(2).join(" ") !== "--apply") {
  console.log(
    "Use bun run db:copy-to-neon --apply to copy AURORA_DATABASE_URL into an empty NEON_DATABASE_URL.",
  );
} else {
  copyToNeon(process.env);
}
