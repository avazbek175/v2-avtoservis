import bcrypt from "bcryptjs";
import { db } from "../db";
import { pool } from "../db";
import { migrate } from "../db/migrate";
import { seed } from "../db/seed";

/**
 * CLI first-run setup: `npm run setup -- --username admin --password secret --name "Admin"`.
 * Equivalent to POST /api/auth/setup but usable without a running server.
 */
function arg(name: string): string | undefined {
  const index = process.argv.indexOf(`--${name}`);
  return index >= 0 ? process.argv[index + 1] : undefined;
}

async function main(): Promise<void> {
  const username = (arg("username") ?? process.env.SETUP_USERNAME ?? "").trim();
  const password = arg("password") ?? process.env.SETUP_PASSWORD ?? "";
  const fullName = (arg("name") ?? process.env.SETUP_FULL_NAME ?? "Administrator").trim();
  const email = (arg("email") ?? process.env.SETUP_EMAIL ?? "").trim();

  if (username.length < 3) throw new Error("--username kamida 3 belgi bo'lishi kerak");
  if (!/^[a-zA-Z0-9_.-]+$/.test(username)) throw new Error("--username faqat harf, raqam, _ . - dan iborat bo'lsin");
  if (password.length < 8) throw new Error("--password kamida 8 belgi bo'lishi kerak");
  if (fullName.length < 2) throw new Error("--name kamida 2 belgi bo'lishi kerak");

  await migrate();
  await seed();

  const existing = await db.prepare("SELECT count(*)::int AS count FROM users").get<{ count: number }>();
  if ((existing?.count ?? 0) > 0) {
    throw new Error("Tizim allaqachon sozlangan (foydalanuvchilar mavjud).");
  }

  const hash = await bcrypt.hash(password, 10);
  await db
    .prepare(
      `INSERT INTO users (full_name, username, email, password_hash, role, permissions, is_active)
       VALUES (?, ?, ?, ?, 'super_admin', '[]', TRUE)`,
    )
    .run(fullName, username, email || null, hash);

  console.log(`[setup] super admin yaratildi: ${username}`);
}

main()
  .catch((error) => {
    console.error("[setup] failed:", error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
