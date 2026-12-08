/** Shared types, schema fragments, and validation helpers for AI tools. */
import { z } from "zod";

export interface ToolSpec {
  name: string;
  description: string;
  schema: Record<string, unknown>;
}

export const reasonField = z.string().max(400).optional();
export const dateStr = z.string().regex(/^\d{4}(-\d{2}(-\d{2})?)?$/);
export const timeStr = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/)
  .optional();

/** Manual statuses the AI may propose (excludes "sent" — marking sent stays manual). */
export const aiEditableStatuses = [
  "preparing",
  "in_process",
  "on_hold",
  "offer",
  "rejected",
  "withdrawn",
  "undelivered",
] as const;

export function describeZodError(error: z.ZodError): string {
  const issue = error.issues[0];
  if (!issue) return "invalid";
  const path = issue.path.length ? `${issue.path.join(".")}: ` : "";
  return `${path}${issue.message}`;
}
