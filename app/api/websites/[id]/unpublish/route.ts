import { NextRequest, NextResponse } from "next/server";
import { auth } from "@clerk/nextjs/server";
import { getCurrentUser } from "@/lib/auth";
import { unpublishSite } from "@/lib/publish-site";

// POST /api/websites/[id]/unpublish — take a saved site off its public link.
//
// Owner only, and no plan is needed: an account whose month has ended can still
// take its page down. The slug is kept so publishing again reuses the address.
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
    const result = await unpublishSite(dbUser.id, id);

    if (!result.ok) {
      return NextResponse.json({ error: "Website not found" }, { status: 404 });
    }

    return NextResponse.json({ published: false, wasPublished: result.wasPublished });
  } catch (error) {
    console.error("Could not unpublish website:", error);
    return NextResponse.json(
      { error: "Could not unpublish this site" },
      { status: 500 }
    );
  }
}
