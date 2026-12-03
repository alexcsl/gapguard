import { ACTION_HEADERS } from "@/lib/web/actions";

export const dynamic = "force-static";

export function GET() {
  return Response.json({ rules: [{ pathPattern: "/api/actions/**", apiPath: "/api/actions/**" }] }, { headers: ACTION_HEADERS });
}

export function OPTIONS() {
  return new Response(null, { headers: ACTION_HEADERS });
}
