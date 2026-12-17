// Travel Deal Agent - local web server.
// - Serves the UI in ./public
// - Stores your profile (benefits wallet + defaults) and search history in ./data
// - Runs the Claude-powered search agent at POST /api/search, streaming progress
//   and the report back to the browser as Server-Sent Events.

import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import express from "express";
import Anthropic, {
  APIConnectionError, APIError, AuthenticationError, BadRequestError, CredentialsError,
  PermissionDeniedError, RateLimitError,
} from "@anthropic-ai/sdk";
import { SYSTEM_PROMPT, buildUserPrompt } from "./agent/prompt.js";

const here = path.dirname(fileURLToPath(import.meta.url));

// Minimal .env loader (Node 18 has no --env-file). Existing env vars win.
const envPath = path.join(here, ".env");
if (fs.existsSync(envPath)) {
  for (const line of fs.readFileSync(envPath, "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/i);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
}

const PORT = Number(process.env.PORT) || 3000;
const MODEL = process.env.CLAUDE_MODEL || "claude-opus-5-5";
const MAX_CONTINUATIONS = 8; // how many times we resume a paused server-tool turn
const HISTORY_LIMIT = 30;

// ---------- Local storage on disk ----------
const DATA_DIR = path.join(here, "data");
const PROFILE_FILE = path.join(DATA_DIR, "profile.json");
const HISTORY_FILE = path.join(DATA_DIR, "history.json");
fs.mkdirSync(DATA_DIR, { recursive: true });

function readJson(file, fallback) {
  try { return JSON.parse(fs.readFileSync(file, "utf8")); } catch { return fallback; }
}
function writeJson(file, value) {
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(value, null, 2));
  fs.renameSync(tmp, file); // atomic replace, so a crash never leaves a half-written file
}
const emptyProfile = () => ({ benefits: [], defaults: {}, lastTrip: null, updatedAt: null });

// Resolves ANTHROPIC_API_KEY, ANTHROPIC_AUTH_TOKEN, or an `ant auth login` profile.
const client = new Anthropic();

const app = express();
app.use(express.json({ limit: "2mb" }));
app.use(express.static(path.join(here, "public")));
app.use("/vendor/marked", express.static(path.join(here, "node_modules/marked/lib")));

// ---------- Profile (wallet + defaults) ----------
app.get("/api/profile", (_req, res) => {
  res.json({ ...emptyProfile(), ...readJson(PROFILE_FILE, {}) });
});

app.put("/api/profile", (req, res) => {
  const body = req.body || {};
  const current = { ...emptyProfile(), ...readJson(PROFILE_FILE, {}) };
  const next = {
    benefits: Array.isArray(body.benefits) ? body.benefits.slice(0, 200) : current.benefits,
    defaults: body.defaults && typeof body.defaults === "object" ? body.defaults : current.defaults,
    lastTrip: body.lastTrip !== undefined ? body.lastTrip : current.lastTrip,
    updatedAt: new Date().toISOString(),
  };
  writeJson(PROFILE_FILE, next);
  res.json(next);
});

// ---------- Search history ----------
app.get("/api/history", (_req, res) => {
  const items = readJson(HISTORY_FILE, []);
  res.json(items.map(({ report, ...meta }) => meta)); // list view without the full report text
});
app.get("/api/history/:id", (req, res) => {
  const item = readJson(HISTORY_FILE, []).find((h) => h.id === req.params.id);
  if (!item) return res.status(404).json({ error: "Not found" });
  res.json(item);
});
app.delete("/api/history/:id", (req, res) => {
  writeJson(HISTORY_FILE, readJson(HISTORY_FILE, []).filter((h) => h.id !== req.params.id));
  res.json({ ok: true });
});

// The agent ends its report with a ```deal-summary JSON block; keep a parsed copy for list views.
function extractSummary(md) {
  const m = md.match(/```deal-summary\s*([\s\S]*?)```/);
  if (!m) return null;
  try { return JSON.parse(m[1]); } catch { return null; }
}

function saveHistory(entry) {
  const items = readJson(HISTORY_FILE, []);
  items.unshift(entry);
  writeJson(HISTORY_FILE, items.slice(0, HISTORY_LIMIT));
}

// ---------- The agent ----------
app.post("/api/search", async (req, res) => {
  res.writeHead(200, {
    "Content-Type": "text/event-stream",
    "Cache-Control": "no-cache",
    Connection: "keep-alive",
  });
  const send = (event, data) => res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);

  let aborted = false;
  res.on("close", () => { aborted = true; });

  const startedAt = Date.now();
  let report = "";
  let searches = 0;
  let fetches = 0;

  try {
    const { trip, benefits, preferences } = req.body || {};
    if (!trip || !trip.destination) throw new UserError("Please enter at least a destination.");

    const messages = [{ role: "user", content: buildUserPrompt({ trip, benefits, preferences }) }];
    send("status", { text: "Planning the search strategy" });

    for (let turn = 0; turn <= MAX_CONTINUATIONS && !aborted; turn++) {
      const stream = client.beta.messages.stream({
        model: MODEL,
        max_tokens: 64000,
        betas: ["server-side-fallback-2026-07-01"],
        fallbacks: "default", // if a request is declined, the API retries it on a fallback model
        thinking: { type: "adaptive" },
        output_config: { effort: "high" },
        cache_control: { type: "ephemeral" },
        system: SYSTEM_PROMPT,
        tools: [
          { type: "web_search_20260318", name: "web_search", max_uses: 30 },
          { type: "web_fetch_20260318", name: "web_fetch", max_uses: 20 },
        ],
        messages,
      });

      // Track server tool inputs so the UI can show what the agent is searching for.
      const pending = new Map(); // block index -> { name, json }
      for await (const event of stream) {
        if (aborted) { stream.abort(); break; }
        if (event.type === "content_block_start") {
          const b = event.content_block;
          if (b.type === "server_tool_use") pending.set(event.index, { name: b.name, json: "" });
        } else if (event.type === "content_block_delta") {
          if (event.delta.type === "text_delta") {
            report += event.delta.text;
            send("text", { text: event.delta.text });
          } else if (event.delta.type === "input_json_delta" && pending.has(event.index)) {
            pending.get(event.index).json += event.delta.partial_json;
          }
        } else if (event.type === "content_block_stop" && pending.has(event.index)) {
          const { name, json } = pending.get(event.index);
          pending.delete(event.index);
          let input = {};
          try { input = JSON.parse(json || "{}"); } catch { /* partial input; show generic status */ }
          if (name === "web_search") {
            searches++;
            send("tool", { kind: "search", text: input.query || "Searching", count: searches });
          } else if (name === "web_fetch") {
            fetches++;
            send("tool", { kind: "fetch", text: input.url || "Reading a page", count: fetches });
          }
        }
      }
      if (aborted) break;

      const message = await stream.finalMessage();

      if (message.stop_reason === "pause_turn") {
        // Long server-tool turn: hand the partial turn back so the server continues it.
        messages.push({ role: "assistant", content: message.content });
        send("status", { text: "Still researching" });
        continue;
      }
      if (message.stop_reason === "refusal") {
        throw new UserError("The model declined this request. Try rephrasing the trip details.");
      }
      if (message.stop_reason === "max_tokens") {
        send("status", { text: "Report hit the length limit and may be cut off" });
      }
      break;
    }

    if (!aborted && report.trim()) {
      const id = crypto.randomUUID();
      saveHistory({
        id,
        createdAt: new Date().toISOString(),
        durationMs: Date.now() - startedAt,
        searches,
        fetches,
        trip,
        summary: extractSummary(report),
        report,
      });
      send("saved", { id });
    }
    send("done", { searches, fetches });
  } catch (err) {
    send("error", { message: describeError(err) });
  } finally {
    res.end();
  }
});

class UserError extends Error {}

function describeError(err) {
  if (err instanceof UserError) return err.message;
  if (err instanceof CredentialsError || err instanceof AuthenticationError) {
    return "Claude API authentication failed. Set ANTHROPIC_API_KEY in the .env file (or run `ant auth login`), then restart the server.";
  }
  if (err instanceof PermissionDeniedError) {
    return "Your Claude API account doesn't have access to this model or to web search. Enable web search in the Claude Console settings.";
  }
  if (err instanceof RateLimitError) return "Rate limited by the Claude API. Wait a minute and try again.";
  if (err instanceof BadRequestError) return `The Claude API rejected the request: ${err.message}`;
  if (err instanceof APIConnectionError) return "Couldn't reach the Claude API. Check your internet connection.";
  if (err instanceof APIError) return `Claude API error (${err.status ?? "unknown"}): ${err.message}`;
  console.error(err);
  return `Unexpected error: ${err?.message || err}`;
}

app.listen(PORT, () => {
  console.log(`Travel Deal Agent running at http://localhost:${PORT}`);
});
