import { z } from "zod";

// Validate configuration without printing any environment variable values.
const required = [
  "NEXT_PUBLIC_SUPABASE_URL",
  "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY",
  "SUPABASE_SECRET_KEY",
  "POLICY_OPERATOR_NAME",
  "POLICY_CONTACT_EMAIL",
  "DATABASE_URL",
  "TMDB_READ_ACCESS_TOKEN",
];
const missing = required.filter((name) => !process.env[name]?.trim());
if (missing.length) {
  console.error(`Missing Vercel Production environment variables: ${missing.join(", ")}`);
  process.exit(1);
}

if (!z.email().safeParse(process.env.POLICY_CONTACT_EMAIL.trim()).success) {
  console.error("Invalid POLICY_CONTACT_EMAIL. Check the public contact address.");
  process.exit(1);
}
if (!process.env.KAKAO_ADMIN_KEY?.trim()) {
  console.warn("KAKAO_ADMIN_KEY is missing. Kakao-linked accounts will need operator assistance to withdraw.");
}

if (process.env.NEXT_PUBLIC_SUPABASE_KAKAO_ENABLED === "true" && !/^[1-9]\d{0,19}$/.test(process.env.KAKAO_APP_ID?.trim() ?? "")) {
  console.warn("KAKAO_APP_ID is missing or invalid. Verify Kakao unlink webhook settings.");
}

const databaseUrl = URL.parse(process.env.DATABASE_URL.trim());
if (!databaseUrl?.hostname || !["postgres:", "postgresql:"].includes(databaseUrl.protocol)) {
  console.error("Invalid DATABASE_URL. Check the PostgreSQL URL inside the Vercel Production build.");
  process.exit(1);
}
console.log("Required production environment variables are configured.");
