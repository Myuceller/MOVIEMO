import { contactEmail, policyContact } from "@/components/policies/operator";

export function GET() {
  return Response.json(
    { contactEmail, policyContact },
    { headers: { "Cache-Control": "public, max-age=300" } },
  );
}
