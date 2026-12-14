import { NextRequest, NextResponse } from "next/server";
import { readPublicSite } from "@/lib/publish-site";

// The whole point of a published site is that anyone can open it, so this route
// asks for no sign-in and no Clerk middleware (middleware.ts matches only
// /dashboard and /api). It serves the HTML that was stored when the site was
// built, nothing generated per request, and nothing from any other account.
export const dynamic = "force-dynamic";

const NOT_FOUND_HTML = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>Page not found</title>
<style>
  body { margin:0; min-height:100vh; display:flex; align-items:center; justify-content:center;
         background:#f9fafb; color:#111827;
         font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Helvetica,Arial,sans-serif; }
  main { max-width:26rem; padding:2rem; text-align:center; }
  h1 { font-size:1.25rem; margin:0 0 .5rem; }
  p { margin:0; font-size:.9375rem; line-height:1.6; color:#6b7280; }
</style>
</head>
<body>
<main>
  <h1>This page is not published</h1>
  <p>There is no public site at this address. If you were given this link, the owner has not published it, or their plan has ended.</p>
</main>
</body>
</html>`;

function notFound(): NextResponse {
  return new NextResponse(NOT_FOUND_HTML, {
    status: 404,
    headers: {
      "content-type": "text/html; charset=utf-8",
      // Never let a 404 be cached onto a slug that may go live a minute later.
      "cache-control": "no-store",
      "x-robots-tag": "noindex",
    },
  });
}

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ slug: string }> }
) {
  const { slug } = await params;

  try {
    const site = await readPublicSite(slug);
    if (!site.found) return notFound();

    return new NextResponse(site.html, {
      status: 200,
      headers: {
        "content-type": "text/html; charset=utf-8",
        // Unpublishing and a lapsed plan have to take effect immediately, so
        // the browser must revalidate every time rather than hold the page.
        "cache-control": "public, max-age=0, must-revalidate",
      },
    });
  } catch (error) {
    console.error("Could not serve published site:", error);
    return new NextResponse(
      "<!DOCTYPE html><html lang=\"en\"><head><meta charset=\"utf-8\"><title>Temporarily unavailable</title></head>" +
        "<body><p>This page could not be loaded. Please try again shortly.</p></body></html>",
      {
        status: 503,
        headers: {
          "content-type": "text/html; charset=utf-8",
          "cache-control": "no-store",
        },
      }
    );
  }
}
