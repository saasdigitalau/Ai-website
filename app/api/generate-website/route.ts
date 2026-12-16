import { NextRequest, NextResponse } from "next/server";
import { generateWebsite } from "@/app/lib/website-generator";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import {
  OUT_OF_CREDITS_MESSAGE,
  refundSiteCredit,
  spendSiteCredit,
} from "@/lib/site-credits";

// The marketing site's free try-it box calls this route from the browser, so
// this one route answers CORS — and only for these origins. Every other route
// stays closed.
const ALLOWED_ORIGINS = [
  "https://sitelaunch.live",
  "https://www.sitelaunch.live",
  "http://localhost:5173", // the marketing site's vite dev server
  // The marketing site's working (pre-publish) environment, so the try-it box
  // can be tried there before a publish.
  "https://fee29ad3c63fc2e6abdcadd52615bcd4-dev.conew.app",
];

function corsHeaders(origin: string | null): Record<string, string> {
  const headers: Record<string, string> = { Vary: "Origin" };
  if (origin && ALLOWED_ORIGINS.includes(origin)) {
    headers["Access-Control-Allow-Origin"] = origin;
    headers["Access-Control-Allow-Methods"] = "POST, OPTIONS";
    headers["Access-Control-Allow-Headers"] = "Content-Type";
    headers["Access-Control-Max-Age"] = "86400";
  }
  return headers;
}

function json(body: unknown, status: number, origin: string | null) {
  return NextResponse.json(body, { status, headers: corsHeaders(origin) });
}

export async function OPTIONS(req: NextRequest) {
  return new NextResponse(null, {
    status: 204,
    headers: corsHeaders(req.headers.get("origin")),
  });
}

export async function POST(req: NextRequest) {
  const origin = req.headers.get("origin");

  try {
    const body = await req.json();
    const { description, businessType, name, lang } = body;
    // The "3D visuals" switch. The generator also turns the layer on for a
    // description that asks for 3D, so a plain `false` never suppresses it.
    const threeD = body?.threeD === true;
    if (!description) {
      return json({ error: "Description is required" }, 400, origin);
    }

    // Signed-in generation costs one site credit, spent before any work is done
    // so parallel requests cannot double-spend the last credit. Anonymous / demo
    // generation stays free and writes no row.
    const user = await getCurrentUser();

    if (user) {
      const spend = await spendSiteCredit(user.id);
      if (!spend.ok) {
        return json(
          { error: OUT_OF_CREDITS_MESSAGE, creditsRemaining: 0 },
          402,
          origin
        );
      }

      try {
        const website = await generateWebsite(
          description,
          businessType,
          name,
          lang,
          threeD
        );

        // Persist the generated site for signed-in users only.
        let savedId: string | null = null;
        try {
          const saved = await prisma.website.create({
            data: {
              userId: user.id,
              name: website.metadata.name,
              description: website.metadata.description,
              businessType: website.metadata.businessType,
              html: website.html,
            },
            select: { id: true },
          });
          savedId = saved.id;
        } catch (saveError) {
          // A failed save (e.g. no database configured) must never break
          // generation — the credit is still spent because the site was built.
          console.error("Could not save generated website:", saveError);
        }

        return json(
          {
            ...website,
            savedId,
            creditsRemaining: spend.remaining,
          },
          200,
          origin
        );
      } catch (generateError) {
        // The build failed, so the credit it paid for is given back.
        await refundSiteCredit(user.id).catch((refundError) =>
          console.error("Could not refund site credit:", refundError)
        );
        throw generateError;
      }
    }

    const website = await generateWebsite(description, businessType, name, lang, threeD);
    return json({ ...website, savedId: null }, 200, origin);
  } catch (error: any) {
    console.error("API Error in generate-website:", error);
    return json(
      { error: error?.message || "Internal server error" },
      500,
      origin
    );
  }
}
