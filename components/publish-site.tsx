"use client";

import { useState } from "react";
import Link from "next/link";

// The publish control on a saved site. Publishing puts the stored page on a
// public link — app.sitelaunch.live/s/<slug> — and unpublishing takes it down
// again; the slug is kept, so republishing reuses the same address. Everything
// that decides whether that is allowed lives on the server (the route checks
// the plan and the owner); this component only shows the result, including the
// refusal, in plain words.
export default function PublishSite({
  websiteId,
  initialPublished,
  initialUrl,
  plan,
}: {
  websiteId: string;
  initialPublished: boolean;
  /** The public address when the site is already published, otherwise null. */
  initialUrl: string | null;
  /** The plan the account is entitled to right now — "free" cannot publish. */
  plan: string;
}) {
  const [published, setPublished] = useState(initialPublished);
  const [url, setUrl] = useState<string | null>(initialUrl);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const canPublish = plan !== "free";

  async function call(action: "publish" | "unpublish") {
    setBusy(true);
    setError(null);
    setCopied(false);
    try {
      const response = await fetch(`/api/websites/${websiteId}/${action}`, {
        method: "POST",
      });
      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        setError(
          data?.error ||
            (action === "publish"
              ? "This site could not be published. Please try again."
              : "This site could not be unpublished. Please try again.")
        );
        return;
      }

      if (action === "publish") {
        setPublished(true);
        setUrl(data.url ?? null);
      } else {
        setPublished(false);
      }
    } catch {
      setError("Could not reach the server. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  async function copyLink() {
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
    } catch {
      setError("Could not copy the link — select it and copy it by hand.");
    }
  }

  return (
    <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="font-heading text-lg font-bold text-gray-900">Public link</h2>
          <p className="mt-1 text-sm text-gray-500 max-w-xl">
            Publishing puts this page on a public link anyone can open. It does
            not include a custom domain, analytics or a CDN — the address is
            app.sitelaunch.live/s/&lt;name&gt; and nothing else.
          </p>
        </div>

        <div className="flex items-center gap-2">
          {published ? (
            <button
              type="button"
              onClick={() => call("unpublish")}
              disabled={busy}
              className="px-4 py-2 rounded-xl text-sm font-bold text-gray-700 bg-gray-100 hover:bg-gray-200 disabled:opacity-60 transition-colors"
            >
              {busy ? "Working…" : "Unpublish"}
            </button>
          ) : (
            <button
              type="button"
              onClick={() => call("publish")}
              disabled={busy || !canPublish}
              className="px-4 py-2 rounded-xl text-sm font-bold text-white bg-gradient-to-r from-indigo-500 to-purple-600 shadow-md hover:brightness-110 disabled:opacity-60 transition-all"
            >
              {busy ? "Working…" : "Publish"}
            </button>
          )}
        </div>
      </div>

      {published && url && (
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <a
            href={url}
            target="_blank"
            rel="noopener noreferrer"
            className="text-sm font-semibold text-indigo-600 hover:underline break-all"
          >
            {url}
          </a>
          <button
            type="button"
            onClick={copyLink}
            className="px-3 py-1.5 rounded-lg text-xs font-bold text-indigo-600 bg-indigo-50 hover:bg-indigo-100 transition-colors"
          >
            {copied ? "Copied" : "Copy link"}
          </button>
        </div>
      )}

      {!canPublish && (
        <p className="mt-4 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-800">
          Publishing needs a paid plan: Starter A$25, Pro A$50 or Business A$100
          for one month.{" "}
          <Link href="/dashboard/settings" className="font-bold underline">
            Buy a month in Settings
          </Link>
          .
        </p>
      )}

      {error && (
        <p className="mt-4 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </p>
      )}
    </div>
  );
}
