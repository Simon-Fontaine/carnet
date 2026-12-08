/**
 * Two-tier tool registry for the unified Carnet AI assistant.
 *
 * - Tier A (read tools): non-terminal, executed locally through the privacy
 *   firewall (`privacy.ts`), results fed straight back to the model.
 * - Tier B (proposal tools): terminal, validated with Zod, NEVER mutating
 *   state silently. Every proposal renders as a Review Card where the person
 *   accepts or refuses, with Undo on every accepted change.
 *
 * Strictly excluded: any `delete_*` tool and `markSent` (freezing PDFs and
 * marking an application sent remain manual actions).
 */
export {
  type ActionProposal,
  type AppAction,
  appActionSchema,
  applyActionProposal,
  type LocalActionOverrides,
  validateActionBatch,
} from "./actions";
export {
  applyCreateDoc,
  type CreateDocProposal,
  type CreateDocSpec,
  createDocSchema,
  validateCreateDoc,
} from "./documents";
export {
  applyProfileProposal,
  type ProfileEdit,
  type ProfileProposal,
  profileEditSchema,
  validateProfileBatch,
} from "./profile";
export { isReadTool, readToolSpecs, runReadTool } from "./read";
export type { ToolSpec } from "./shared";
export {
  createDocumentSpec,
  draftMessageSpec,
  proposeActionsSpec,
  proposeEditsSpec,
  proposeProfileEditsSpec,
  unifiedToolSpecs,
} from "./specs";
