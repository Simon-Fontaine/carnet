/**
 * Vercel Web Analytics, loaded only after the visitor accepts (consent.tsx).
 * Every page view goes through `clean` first: the address keeps only the
 * page's kind (never an identifier, a query or a fragment), and nothing is
 * sent once the visitor has changed their mind. No content is ever sent.
 */
import { Analytics } from "@vercel/analytics/react";
import { consent, publicPath } from "~/lib/consent";

const clean = consent.beforeSend(publicPath);

export default function VercelAnalytics() {
  return <Analytics beforeSend={clean} />;
}
