/**
 * The four AI providers, answered locally: nothing reaches the network,
 * nothing is spent. Each mock streams what its API streams (Anthropic
 * Messages, OpenAI and OpenRouter Responses, Gemini Interactions) and reads
 * the request to decide what to answer: an offer summary, a CV to import, a
 * reply to a thank-you, two proposed changes to the document, or, beside
 * every page, a drafted follow-up.
 */
import type { BrowserContext, Request, Route } from "@playwright/test";

/** A request body, as far as the mocks and checks read it. */
export interface Body {
  model?: string;
  tools?: { name?: string; function?: { name?: string } }[];
  messages?: Turn[];
  input?: Turn[];
  code?: string;
  code_verifier?: string;
}

interface Turn {
  role?: string;
  type?: string;
  content?: unknown;
}

export interface Call {
  provider:
    | "anthropic"
    | "openai"
    | "gemini"
    | "openrouter"
    | "openrouter-auth"
    | "openrouter-keys";
  url: string;
  body?: Body | null;
  headers?: Record<string, string>;
  /** Set when the mock intentionally returns HTTP 429 to exercise retry logic. */
  simulated429?: boolean;
}

interface Answer {
  text: string;
  tool?: { name: string; input: unknown };
}

const rand = () => Math.random().toString(36).slice(2, 10);
const pieces = (text: string, size: number) =>
  text.match(new RegExp(`[\\s\\S]{1,${size}}`, "g")) ?? [];

/** Every string inside a JSON value. */
function strings(value: unknown, out: string[] = []): string[] {
  if (typeof value === "string") out.push(value);
  else if (Array.isArray(value)) for (const v of value) strings(v, out);
  else if (value && typeof value === "object")
    for (const v of Object.values(value)) strings(v, out);
  return out;
}

const STATE = "[Document (current state)]";

/** The document state the app sent most recently, parsed. */
export function documentState(body: unknown): unknown {
  const last = strings(body)
    .filter((s) => s.includes(STATE))
    .at(-1);
  if (!last) return null;
  let rest = last.slice(last.indexOf(STATE) + STATE.length).trimStart();
  const end = rest.search(/\r?\n\r?\n\[|\r?\n<\/carnet_state>/);
  if (end >= 0) rest = rest.slice(0, end);
  try {
    return JSON.parse(rest);
  } catch {
    return null;
  }
}

/** The text of the last thing the person wrote. */
export function lastUserText(body: Body | null | undefined): string {
  const turns = body?.messages ?? body?.input ?? [];
  for (const turn of [...turns].reverse()) {
    if (turn?.role === "user") {
      if (typeof turn.content === "string") return turn.content;
      if (Array.isArray(turn.content)) {
        const texts = (turn.content as { type?: string; text?: string }[])
          .filter((b) => b?.type === "text" && typeof b.text === "string")
          .map((b) => b.text as string);
        if (texts.length) return texts.join("\n");
      }
    }
    if (turn?.type === "user_input") return strings(turn.content).join(" ");
  }
  return "";
}

const toolNames = (body: Body | null) =>
  (body?.tools ?? []).map((t) => t.name ?? t.function?.name ?? "");

interface Wording {
  key: string;
  text: string;
}

/** { key, text } of every wording in a document state. */
function wordings(state: unknown, lang: string, out: Wording[] = []) {
  if (Array.isArray(state)) for (const v of state) wordings(v, lang, out);
  else if (state && typeof state === "object") {
    const o = state as Record<string, unknown>;
    if (typeof o.key === "string") {
      const text =
        typeof o.text === "string" ? o.text : (o[lang] ?? o.fr ?? o.en);
      if (typeof text === "string" && text) out.push({ key: o.key, text });
    }
    for (const v of Object.values(o))
      if (v && typeof v === "object") wordings(v, lang, out);
  }
  return out;
}

/**
 * Two changes, in the document's language: the headline, and one point with
 * a term the profile lacks.
 */
function editsFor(body: Body | null) {
  const state = documentState(body);
  if (!state || typeof state !== "object") return [];
  const lang = (state as { lang?: string }).lang ?? "fr";
  const say = (fr: string, en: string) => (lang === "en" ? en : fr);
  const all = wordings(state, lang);
  const headline = all.find((w) => w.key === "headline");
  const point = all.find((w) => w.key.includes(":b:"));
  const edits: { op: string; key: string; text: string; reason: string }[] = [];
  if (headline)
    edits.push({
      op: "set_text",
      key: "headline",
      text: `${headline.text} · ${say("réseaux sociaux", "social media")}`,
      reason: say(
        "Reprend le vocabulaire de l'offre.",
        "Uses the offer's own words.",
      ),
    });
  if (point)
    edits.push({
      op: "set_text",
      key: point.key,
      text: `${point.text.replace(/[.\s]+$/, "")}${say(", avec un suivi dans Power BI.", ", with tracking in Power BI.")}`,
      reason: say(
        "L'offre insiste sur le suivi des résultats.",
        "The offer stresses tracking results.",
      ),
    });
  return edits;
}

const offerSummary = {
  missions: [
    "Animer les réseaux sociaux de la marque",
    "Organiser les événements clients",
  ],
  requirements: ["3 ans d'expérience en communication", "Bon niveau d'anglais"],
  keywords: ["réseaux sociaux", "événementiel", "relations presse"],
  language: "fr",
  contract: "CDI, temps plein",
};

/** The profile an AI would read from the pasted CV (with things to repair). */
export const importedProfile = {
  format: "carnet-profile",
  version: 1,
  name: "Alex Exemple",
  headline: { fr: "Comptable" },
  contact: {
    email: "alex@example.org",
    location: "Liège",
    website: "www.example.org",
  },
  sections: [
    {
      id: "experience",
      kind: "entries",
      title: { fr: "Expérience" },
      entries: [
        {
          id: "Exp 1",
          title: { fr: "Comptable" },
          subtitle: "Exemple SA",
          period: { start: "3/2021", end: "present" },
          highlights: ["Clôtures mensuelles"],
        },
      ],
    },
  ],
};

/** Find an application id mentioned in the prompt from Carnet's context lines. */
function findAppId(body: Body | null, said: string): string {
  const all = strings(body).join("\n");
  // Compact index: "- [id] Company (Position) — ..."
  for (const [, id, name] of all.matchAll(/^- \[(\w+)\] ([^—\n]+)/gm)) {
    const clean = name.trim();
    const company = clean.split(" (")[0].trim();
    if (said.includes(clean) || (company && said.includes(company))) return id;
  }
  // Todo/quiet lines: "- Company (Position) [id]: ..."
  for (const [, name, id] of all.matchAll(/^- (.+?) \[(\w+)\]: /gm)) {
    const company = name.split(" (")[0].trim();
    if (said.includes(name) || (company && said.includes(company))) return id;
  }
  return "";
}

function isUserTextTurn(turn: Turn | undefined): boolean {
  if (!turn) return false;
  if (turn.type === "user_input") return true;
  if (turn.role !== "user") return false;
  if (typeof turn.content === "string") return true;
  if (Array.isArray(turn.content)) {
    return (turn.content as { type?: string; text?: string }[]).some(
      (b) => b?.type === "text" && typeof b.text === "string",
    );
  }
  return false;
}

/** Whether a previous round already returned a read-tool result for this user turn. */
function hasToolResultAfterLastUser(body: Body | null, name: string): boolean {
  const turns = body?.messages ?? body?.input ?? [];
  let sawResult = false;
  let sawTool = false;
  for (let i = turns.length - 1; i >= 0; i--) {
    const turn = turns[i];
    if (isUserTextTurn(turn)) break;
    const text = JSON.stringify(turn);
    if (/tool_result|function_call_output|function_result/.test(text))
      sawResult = true;
    if (text.includes(`"${name}"`)) sawTool = true;
  }
  return sawResult && sawTool;
}

/**
 * The unified assistant mock: handles offer summaries, CV import, document
 * edits, follow-ups, multi-step read tools → Review Cards, profile edits, and
 * general advice.
 */
function answerFor(body: Body | null): Answer {
  const full = lastUserText(body);
  const said = full.split("</carnet_state>").at(-1)?.trim() ?? "";
  const english = JSON.stringify(body ?? {}).includes("Reply in English");
  const say = (fr: string, en: string) => (english ? en : fr);

  if (toolNames(body).includes("propose_offer_summary"))
    return {
      text: "",
      tool: { name: "propose_offer_summary", input: offerSummary },
    };
  if (full.includes("<cv>")) return { text: JSON.stringify(importedProfile) };
  if (/simuler 429/i.test(said))
    return {
      text: say("Réponse après nouvelle tentative.", "Reply after retry."),
    };

  if (/simuler échec puis succès/i.test(said))
    return {
      text: say("Réponse réussie après relance.", "Succeeded after retry."),
    };

  if (/créer une lettre|propose une lettre/i.test(said)) {
    const appId = findAppId(body, said) || findAppId(body, "Studio Pastel");
    return {
      text: say(
        "Je vous propose de créer cette lettre de motivation sur mesure.",
        "I propose creating this tailored cover letter.",
      ),
      tool: {
        name: "create_document",
        input: {
          kind: "letter",
          title: "Lettre – Studio Pastel (sur mesure)",
          lang: "fr",
          ...(appId ? { applicationId: appId } : {}),
          greeting: "Bonjour {{contact}},",
          paragraphs: [
            "Votre travail événementiel correspond directement à mon parcours.",
          ],
          reason: "Lettre adaptée à Studio Pastel.",
        },
      },
    };
  }

  if (/simuler proposition invalide/i.test(said))
    return {
      text: "",
      tool: {
        name: "propose_profile_edits",
        input: { edits: [{ op: "update_highlight", lang: "fr" }] },
      },
    };

  if (/retire mailchimp|remove mailchimp/i.test(said)) {
    if (!hasToolResultAfterLastUser(body, "get_profile")) {
      return {
        text: "",
        tool: { name: "get_profile", input: {} },
      };
    }
    return {
      text: say(
        "Voici les modifications proposées pour votre profil.",
        "Here are the proposed updates to your profile.",
      ),
      tool: {
        name: "propose_profile_edits",
        input: {
          edits: [
            {
              op: "set_entry_tags",
              sectionId: "experience",
              entryId: "corail",
              tags: ["Canva", "InDesign", "Meta Business Suite"],
              reason: "Retire Mailchimp des outils.",
            },
          ],
        },
      },
    };
  }

  // Two-step read tool -> Action Review Card test flow
  if (/détails de studio pastel|entretien studio pastel/i.test(said)) {
    const appId = findAppId(body, "Studio Pastel");
    if (!hasToolResultAfterLastUser(body, "get_application") && appId) {
      return {
        text: "",
        tool: { name: "get_application", input: { id: appId } },
      };
    }
    return {
      text: say(
        "J'ai consulté la candidature et je vous propose d'ajouter cet entretien.",
        "I checked the application and propose adding this interview.",
      ),
      tool: {
        name: "propose_actions",
        input: {
          actions: [
            {
              action: "add_event",
              applicationId: appId,
              kind: "interview",
              date: "2026-12-15",
              time: "10:00",
              note: "Entretien RH",
              reason: "Suite à votre échange.",
            },
          ],
        },
      },
    };
  }

  if (/relance|follow-up/i.test(said)) {
    const appId = findAppId(body, said);
    return {
      text: say("Voici un brouillon de relance.", "Here is a draft follow-up."),
      tool: {
        name: "draft_message",
        input: {
          application: appId,
          subject: say(
            "Suivi de ma candidature",
            "Following up on my application",
          ),
          body: say(
            "Bonjour,\n\nJe me permets de revenir vers vous au sujet de ma candidature. Le poste m'intéresse toujours, et je reste disponible pour un entretien.\n\nBien cordialement,\n{{name}}",
            "Hello,\n\nI am following up on my application. I am still interested in the position and available for an interview.\n\nKind regards,\n{{name}}",
          ),
        },
      },
    };
  }

  if (/Merci/i.test(said)) return { text: "Bien noté. Autre chose à revoir ?" };

  const doc = documentState(body);
  if (doc && /adapte|modifie|lettre|cv|tailor|edit/i.test(said)) {
    const edits = editsFor(body);
    if (!edits.length)
      return {
        text: say(
          "Je n'ai rien trouvé à changer.",
          "I found nothing to change.",
        ),
      };
    return {
      text: say(
        "Voici deux propositions pour coller à l'offre. Vérifiez « Power BI » : votre profil n'en parle pas.",
        "Here are two suggestions to match the offer. Check “Power BI”: your profile doesn't mention it.",
      ),
      tool: { name: "propose_edits", input: { edits } },
    };
  }

  return {
    text: say(
      "Trois choses cette semaine :\n- préparer votre entretien ;\n- répondre à l'offre reçue ;\n- relancer la candidature restée sans nouvelles.",
      "Three things this week:\n- prepare your interview;\n- answer the offer you received;\n- follow up on the application with no news.",
    ),
  };
}

// Streams, as each API sends them.

function anthropicStream({ text, tool }: Answer, model?: string) {
  const event = (type: string, data: object) =>
    `event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`;
  let s = event("message_start", {
    message: {
      id: `msg_${rand()}`,
      type: "message",
      role: "assistant",
      model,
      content: [],
      stop_reason: null,
      stop_sequence: null,
      usage: {
        input_tokens: 2400,
        output_tokens: 1,
        cache_read_input_tokens: 0,
        cache_creation_input_tokens: 0,
      },
    },
  });
  let index = 0;
  if (text) {
    s += event("content_block_start", {
      index,
      content_block: { type: "text", text: "" },
    });
    for (const piece of pieces(text, 18))
      s += event("content_block_delta", {
        index,
        delta: { type: "text_delta", text: piece },
      });
    s += event("content_block_stop", { index });
    index++;
  }
  if (tool) {
    s += event("content_block_start", {
      index,
      content_block: {
        type: "tool_use",
        id: `toolu_${rand()}`,
        name: tool.name,
        input: {},
      },
    });
    for (const piece of pieces(JSON.stringify(tool.input), 40))
      s += event("content_block_delta", {
        index,
        delta: { type: "input_json_delta", partial_json: piece },
      });
    s += event("content_block_stop", { index });
  }
  s += event("message_delta", {
    delta: { stop_reason: tool ? "tool_use" : "end_turn", stop_sequence: null },
    usage: { output_tokens: 180 },
  });
  s += event("message_stop", {});
  return s;
}

/** OpenAI's Responses API; OpenRouter's adds a comment and the cost. */
function responsesStream({ text, tool }: Answer, cost?: number) {
  const event = (data: { type: string; [key: string]: unknown }) =>
    `event: ${data.type}\ndata: ${JSON.stringify(data)}\n\n`;
  const output: object[] = [];
  let s = event({
    type: "response.created",
    response: { id: `resp_${rand()}`, status: "in_progress", output: [] },
  });
  s += ": OPENROUTER PROCESSING\n\n";
  if (text) {
    const item = {
      type: "message",
      id: `msg_${rand()}`,
      role: "assistant",
      status: "completed",
      content: [{ type: "output_text", text, annotations: [] }],
    };
    s += event({
      type: "response.output_item.added",
      output_index: output.length,
      item: { ...item, content: [] },
    });
    for (const piece of pieces(text, 18))
      s += event({
        type: "response.output_text.delta",
        output_index: output.length,
        content_index: 0,
        delta: piece,
      });
    s += event({
      type: "response.output_item.done",
      output_index: output.length,
      item,
    });
    output.push(item);
  }
  if (tool) {
    const item = {
      type: "function_call",
      id: `fc_${rand()}`,
      call_id: `call_${rand()}`,
      name: tool.name,
      arguments: JSON.stringify(tool.input),
      status: "completed",
    };
    s += event({
      type: "response.output_item.added",
      output_index: output.length,
      item: { ...item, arguments: "" },
    });
    s += event({
      type: "response.output_item.done",
      output_index: output.length,
      item,
    });
    output.push(item);
  }
  s += event({
    type: "response.completed",
    response: {
      id: `resp_${rand()}`,
      status: "completed",
      output,
      usage: {
        input_tokens: 2400,
        output_tokens: 180,
        input_tokens_details: { cached_tokens: 0 },
        ...(cost !== undefined && { cost }),
      },
    },
  });
  return `${s}data: [DONE]\n\n`;
}

/** Gemini's Interactions API, with a thought signature to send back. */
function geminiStream({ text, tool }: Answer) {
  const event = (data: object) => `data: ${JSON.stringify(data)}\n\n`;
  let index = 0;
  let s = event({ event_type: "step.start", index, step: { type: "thought" } });
  s += event({
    event_type: "step.delta",
    index,
    delta: { type: "thought_signature", signature: "c2lnbmF0dXJl" },
  });
  s += event({ event_type: "step.stop", index });
  index++;
  if (text) {
    s += event({
      event_type: "step.start",
      index,
      step: { type: "model_output" },
    });
    for (const piece of pieces(text, 18))
      s += event({
        event_type: "step.delta",
        index,
        delta: { type: "text", text: piece },
      });
    s += event({ event_type: "step.stop", index });
    index++;
  }
  if (tool) {
    s += event({
      event_type: "step.start",
      index,
      step: { type: "function_call", id: `fc_${rand()}`, name: tool.name },
    });
    for (const piece of pieces(JSON.stringify(tool.input), 40))
      s += event({
        event_type: "step.delta",
        index,
        delta: { type: "arguments_delta", arguments: piece },
      });
    s += event({ event_type: "step.stop", index });
  }
  s += event({
    event_type: "interaction.completed",
    interaction: {
      status: "completed",
      usage: {
        total_input_tokens: 2400,
        total_output_tokens: 180,
        total_thought_tokens: 40,
        total_cached_tokens: 0,
      },
    },
  });
  return s;
}

const cors = (request: Request) => ({
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "GET, POST, OPTIONS",
  "access-control-allow-headers":
    request.headers()["access-control-request-headers"] || "*",
  "access-control-max-age": "600",
});

const json = (route: Route, data: unknown) =>
  route.fulfill({
    status: 200,
    contentType: "application/json",
    headers: cors(route.request()),
    body: JSON.stringify(data),
  });

const stream = (route: Route, body: string) =>
  route.fulfill({
    status: 200,
    contentType: "text/event-stream",
    headers: { ...cors(route.request()), "cache-control": "no-cache" },
    body,
  });

const preflight = (route: Route) =>
  route.fulfill({ status: 204, headers: cors(route.request()) });

function bodyOf(request: Request): Body | null {
  try {
    return request.postDataJSON();
  } catch {
    return null;
  }
}

/** Answers every provider; `log` receives each request that reached one. */
export async function mockProviders(
  context: BrowserContext,
  log: (call: Call) => void,
) {
  const called = (
    provider: Call["provider"],
    request: Request,
    extra?: Partial<Call>,
  ) => {
    const body = bodyOf(request);
    log({
      provider,
      url: request.url(),
      body,
      headers: request.headers(),
      ...extra,
    });
    return body;
  };

  let rateLimitedOnce = false;
  let failedOnce = false;

  await context.route("https://api.anthropic.com/**", (route) => {
    const request = route.request();
    if (request.method() === "OPTIONS") return preflight(route);
    if (request.url().includes("/v1/models"))
      return json(route, {
        data: [],
        has_more: false,
        first_id: null,
        last_id: null,
      });
    const body = bodyOf(request);
    const said = lastUserText(body).split("</carnet_state>").at(-1) ?? "";
    if (/simuler 429/i.test(said) && !rateLimitedOnce) {
      rateLimitedOnce = true;
      called("anthropic", request, { simulated429: true });
      return route.fulfill({
        status: 429,
        contentType: "application/json",
        headers: { ...cors(request), "retry-after": "1" },
        body: JSON.stringify({ error: { message: "rate limited" } }),
      });
    }
    if (/simuler échec puis succès/i.test(said) && !failedOnce) {
      failedOnce = true;
      called("anthropic", request);
      return stream(
        route,
        `event: error\ndata: ${JSON.stringify({ type: "error", error: { type: "invalid_request_error", message: "transient mock failure" } })}\n\n`,
      );
    }
    called("anthropic", request);
    return stream(route, anthropicStream(answerFor(body), body?.model));
  });

  await context.route("https://api.openai.com/**", (route) => {
    const request = route.request();
    if (request.method() === "OPTIONS") return preflight(route);
    if (request.url().includes("/v1/models"))
      return json(route, { object: "list", data: [] });
    const body = called("openai", request);
    return stream(route, responsesStream(answerFor(body)));
  });

  await context.route(
    "https://generativelanguage.googleapis.com/**",
    (route) => {
      const request = route.request();
      if (request.method() === "OPTIONS") return preflight(route);
      if (request.url().includes("/models")) return json(route, { models: [] });
      const body = called("gemini", request);
      return stream(route, geminiStream(answerFor(body)));
    },
  );

  await context.route("https://openrouter.ai/**", (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (request.method() === "OPTIONS") return preflight(route);
    if (url.pathname === "/auth") {
      // The sign-in page: straight back to Carnet with a code.
      called("openrouter-auth", request);
      const back = new URL(url.searchParams.get("callback_url") ?? "");
      back.searchParams.set("code", "test-code");
      back.searchParams.set("state", url.searchParams.get("state") ?? "");
      return route.fulfill({
        status: 302,
        headers: { location: back.toString() },
      });
    }
    if (url.pathname === "/api/v1/auth/keys") {
      called("openrouter-keys", request);
      return json(route, { key: `sk-or-v1-${"0".repeat(48)}` });
    }
    if (url.pathname === "/api/v1/key")
      return json(route, { data: { label: "Carnet", limit: 5 } });
    const body = called("openrouter", request);
    return stream(route, responsesStream(answerFor(body), 0.0012));
  });
}
