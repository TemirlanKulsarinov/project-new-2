import type { NextRequest } from "next/server";

export function originAllowed(request: NextRequest) {
  const origin = request.headers.get("origin");
  const site = request.headers.get("sec-fetch-site");
  if (site === "cross-site" || site === "same-site") return false;
  return !origin || site === "same-origin" || origin === request.nextUrl.origin;
}
