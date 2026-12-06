/**
 * The visitor's choice about analytics, with the same rules as Carnet (core's
 * consent.ts): kept in their browser, no cookie; nothing is measured until
 * they accept, and Global Privacy Control counts as a refusal.
 */
import { consentStore } from "@carnet/core/consent";

export const consent = consentStore("analytics-consent");
