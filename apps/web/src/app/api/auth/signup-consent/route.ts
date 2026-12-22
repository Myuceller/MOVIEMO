import { createSignupConsentHandler } from "@/server/auth/signup-consent";

export const runtime = "nodejs";
export const POST = createSignupConsentHandler();
