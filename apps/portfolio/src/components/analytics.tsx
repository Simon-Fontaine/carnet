"use client";

import { Analytics } from "@vercel/analytics/next";
import { SpeedInsights } from "@vercel/speed-insights/next";
import { consent } from "@/lib/consent";

/**
 * Every event goes through here before it leaves the browser: the query string
 * and the fragment are removed, and nothing is sent any more once the visitor
 * has changed their mind.
 */
const clean = consent.beforeSend();

/** Vercel Web Analytics and Speed Insights. Loaded only after the visitor accepts (see consent.tsx). */
export default function VercelAnalytics() {
  return (
    <>
      <Analytics beforeSend={clean} />
      <SpeedInsights beforeSend={clean} />
    </>
  );
}
