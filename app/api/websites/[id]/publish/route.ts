import { NextRequest, NextResponse } from "next/server";
import { auth } from "@clerk/nextjs/server";
import { getCurrentUser } from "@/lib/auth";
import { PUBLISH_NEEDS_PLAN_MESSAGE, publishSite } from "@/lib/publish-site";

// POST /api/websites/[id]/publish — put a saved site on its public link.
//
// Owner only. A free account is refused with 402 and copy naming the plans; a
// site that is not this user's is a plain 404, so no other account's sites can
// be probed. Publishing twice returns the same address instead of a new one.
export async function POST(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { userId } = await auth();
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const dbUser = await getCurrentUser();
  if (!dbUser) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await params;

  try {
    const result = await publishSite(dbUser.id, id);

    if (result.ok) {
      return NextResponse.json({
        published: true,
        slug: result.slug,
        url: result.url,
        publishedAt: result.publishedAt.toISOString(),
        alreadyPublished: result.alreadyPublished,
      });
    }

    if (result.reason === "plan_required") {
      return NextResponse.json(
        { error: PUBLISH_NEEDS_PLAN_MESSAGE, planRequired: true },
        { status: 402 }
      );
    }

    return NextResponse.json({ error: "Website not found" }, { status: 404 });
  } catch (error) {
    console.error("Could not publish website:", error);
    return NextResponse.json({ error: "Could not publish this site" }, { status: 500 });
  }
}
