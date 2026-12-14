// ---------------------------------------------------------------------------
// Publishing a saved site to a public link
//
// A generated site is a Website row holding one HTML page. Publishing gives it
// a public address — /s/<slug> — and this module owns the three things that
// matter: who may publish, what the slug is, and what the public reader is
// allowed to see.
//
//  * Only the owner may publish or unpublish, and only with a paid plan. The
//    plan is read through lib/entitlements.ts, so a month that has run out
//    reads as free and publishing is refused without a job ever having to run.
//  * The slug is derived from the site name, assigned once, and kept across
//    unpublish/republish so a link that was shared keeps working.
//  * app/s/[slug] serves the stored HTML only while the site is published and
//    the owner's plan is still paid. An unpublished site, an unknown slug and a
//    lapsed plan all answer the same 404, so nothing leaks.
// ---------------------------------------------------------------------------

import { prisma } from "@/lib/prisma";
import { resolveEntitlement } from "@/lib/entitlements";

/**
 * Plain, honest copy for a refused publish. Names the plans and their prices so
 * the person can act on it without hunting for a pricing page — the same shape
 * the credit route uses when it refuses a build.
 */
export const PUBLISH_NEEDS_PLAN_MESSAGE =
  "Publishing a site to a public link needs a paid plan. Plans are bought one month at a time: " +
  "Starter A$25, Pro A$50, Business A$100. Buy a month from Settings to publish this site.";

/** Where a published site can be opened. Nothing prettier exists. */
export function publicSiteBaseUrl(): string {
  const configured = process.env.NEXT_PUBLIC_APP_URL || "https://app.sitelaunch.live";
  return configured.replace(/\/+$/, "");
}

/** The public address of a site, exactly as the owner should see and share it. */
export function publicSiteUrl(slug: string): string {
  return `${publicSiteBaseUrl()}/s/${slug}`;
}

/**
 * Turn a site name into a slug: lowercase, ASCII letters and digits, single
 * hyphens, at most 40 characters. Returns "" when the name has nothing usable
 * in it (a name made only of punctuation, for example).
 */
export function slugifySiteName(name: string): string {
  return name
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "") // strip accents: "café" -> "cafe"
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40)
    .replace(/-+$/g, "");
}

export type PublishResult =
  | { ok: true; slug: string; url: string; publishedAt: Date; alreadyPublished: boolean }
  | { ok: false; reason: "not_found" }
  | { ok: false; reason: "plan_required" };

export type UnpublishResult =
  | { ok: true; wasPublished: boolean }
  | { ok: false; reason: "not_found" };

/**
 * A slug no other site holds. The site name is the first choice; a name with no
 * usable characters falls back to the site id, which is already unique. Collisions
 * get a numeric suffix, so two "Perth Plumbing" sites both publish.
 */
async function uniqueSlug(name: string, websiteId: string): Promise<string> {
  const base = slugifySiteName(name) || `site-${websiteId.slice(-8).toLowerCase()}`;

  for (let attempt = 0; attempt < 50; attempt++) {
    const candidate = attempt === 0 ? base : `${base}-${attempt + 1}`;
    const taken = await prisma.website.findUnique({
      where: { slug: candidate },
      select: { id: true },
    });
    if (!taken) return candidate;
  }

  // Every short candidate is taken; the id suffix cannot collide with itself.
  return `${base}-${websiteId.slice(-8).toLowerCase()}`;
}

/**
 * Publish `websiteId` for `userId`.
 *
 * Refuses (not_found) for a site that does not exist or belongs to someone else,
 * so a second user learns nothing about another account's sites. Refuses
 * (plan_required) for an account whose entitlement is free right now. Publishing
 * an already-published site is a no-op that returns the same URL.
 */
export async function publishSite(
  userId: string,
  websiteId: string,
  now: Date = new Date()
): Promise<PublishResult> {
  const website = await prisma.website.findFirst({
    where: { id: websiteId, userId },
    select: { id: true, name: true, slug: true, published: true, publishedAt: true },
  });
  if (!website) return { ok: false, reason: "not_found" };

  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { plan: true, subscriptionStatus: true, subscriptionEndsAt: true },
  });
  if (resolveEntitlement(user, now).plan === "free") {
    return { ok: false, reason: "plan_required" };
  }

  // Already live: hand back the address it already has. No new slug, no new
  // publishedAt — republishing must not move a link people have been given.
  if (website.published && website.slug) {
    return {
      ok: true,
      slug: website.slug,
      url: publicSiteUrl(website.slug),
      publishedAt: website.publishedAt ?? now,
      alreadyPublished: true,
    };
  }

  const slug = website.slug || (await uniqueSlug(website.name, website.id));
  const publishedAt = website.publishedAt ?? now;

  try {
    await prisma.website.update({
      where: { id: website.id },
      data: { slug, published: true, publishedAt },
    });
  } catch (error: any) {
    // Two publishes of two different sites raced onto the same candidate slug:
    // the unique index refused this one, so ask for another and try again.
    if (error?.code === "P2002") {
      const retrySlug = await uniqueSlug(website.name, website.id);
      await prisma.website.update({
        where: { id: website.id },
        data: { slug: retrySlug, published: true, publishedAt },
      });
      return {
        ok: true,
        slug: retrySlug,
        url: publicSiteUrl(retrySlug),
        publishedAt,
        alreadyPublished: false,
      };
    }
    throw error;
  }

  return {
    ok: true,
    slug,
    url: publicSiteUrl(slug),
    publishedAt,
    alreadyPublished: false,
  };
}

/**
 * Take `websiteId` off the public link for `userId`. The slug is kept, so
 * publishing again reuses the same address. No plan is required to unpublish:
 * an account whose month has ended can still take its page down.
 */
export async function unpublishSite(
  userId: string,
  websiteId: string
): Promise<UnpublishResult> {
  const website = await prisma.website.findFirst({
    where: { id: websiteId, userId },
    select: { id: true, published: true },
  });
  if (!website) return { ok: false, reason: "not_found" };

  if (website.published) {
    await prisma.website.update({
      where: { id: website.id },
      data: { published: false },
    });
  }

  return { ok: true, wasPublished: website.published };
}

export type PublicSite =
  | { found: true; html: string }
  | { found: false };

/**
 * What app/s/[slug] may serve for `slug` at `now`.
 *
 * The stored HTML is returned only when the slug is published AND the owner's
 * plan is paid right now. Everything else — unknown slug, unpublished site,
 * site with no owner, lapsed month — is the same "not found", so the public
 * route cannot be used to read another account's draft or to learn whether a
 * slug exists.
 */
export async function readPublicSite(
  slug: string,
  now: Date = new Date()
): Promise<PublicSite> {
  const website = await prisma.website.findUnique({
    where: { slug },
    select: {
      html: true,
      published: true,
      user: {
        select: { plan: true, subscriptionStatus: true, subscriptionEndsAt: true },
      },
    },
  });

  if (!website || !website.published || !website.user) return { found: false };
  if (resolveEntitlement(website.user, now).plan === "free") return { found: false };

  return { found: true, html: website.html };
}
