import { MODEL_ID, type Settings } from "./settings";

export type SnippetKind = "curl" | "python" | "javascript";

export interface SnippetInput {
  baseUrl: string;
  text: string;
  settings: Settings;
  /** True when the server requires a key; snippets then reference an env var instead of a dummy. */
  authRequired: boolean;
}

/** Fields beyond the OpenAI schema (our extensions). */
function extensions(s: Settings): Record<string, string | number> {
  const ext: Record<string, string | number> = { lang: s.lang, steps: s.steps, normalize: s.normalize };
  if (s.seed !== null) ext.seed = s.seed;
  return ext;
}

function curl({ baseUrl, text, settings: s, authRequired }: SnippetInput): string {
  const body = {
    model: MODEL_ID,
    voice: s.voice,
    input: text,
    response_format: s.format,
    speed: s.speed,
    ...extensions(s),
  };
  const lines = [`curl ${baseUrl}/v1/audio/speech \\`];
  if (authRequired) lines.push(`  -H "Authorization: Bearer $NGUOMONG_API_KEY" \\`);
  lines.push(`  -H "Content-Type: application/json" \\`);
  lines.push(`  -d '${JSON.stringify(body, null, 2).replace(/'/g, "'\\''")}' \\`);
  lines.push(`  -o speech.${s.format}`);
  return lines.join("\n");
}

function python({ baseUrl, text, settings: s, authRequired }: SnippetInput): string {
  const extra = Object.entries(extensions(s))
    .map(([k, v]) => `        ${JSON.stringify(k)}: ${JSON.stringify(v)},`)
    .join("\n");
  const key = authRequired ? 'os.environ["NGUOMONG_API_KEY"]' : '"not-needed"';
  const args = [
    `    model="${MODEL_ID}",`,
    `    voice="${s.voice}",`,
    `    input=${JSON.stringify(text)},`,
    `    response_format="${s.format}",`,
    `    speed=${s.speed},`,
    `    extra_body={\n${extra}\n    },`,
  ].join("\n");
  const call = s.stream ? "client.audio.speech.with_streaming_response.create(" : "client.audio.speech.create(";
  const run = s.stream
    ? `with ${call}\n${args}\n) as response:\n    response.stream_to_file("speech.${s.format}")`
    : `response = ${call}\n${args}\n)\nresponse.write_to_file("speech.${s.format}")`;
  const head = [...(authRequired ? ["import os"] : []), "from openai import OpenAI", ""];
  return [...head, `client = OpenAI(base_url="${baseUrl}/v1", api_key=${key})`, "", run].join("\n");
}

function javascript({ baseUrl, text, settings: s, authRequired }: SnippetInput): string {
  const key = authRequired ? "process.env.NGUOMONG_API_KEY" : '"not-needed"';
  const ext = Object.entries(extensions(s))
    .map(([k, v]) => `  ${k}: ${JSON.stringify(v)},`)
    .join("\n");
  return [
    'import OpenAI from "openai";',
    'import { writeFile } from "node:fs/promises";',
    "",
    `const client = new OpenAI({ baseURL: "${baseUrl}/v1", apiKey: ${key} });`,
    "",
    "const response = await client.audio.speech.create({",
    `  model: "${MODEL_ID}",`,
    `  voice: "${s.voice}",`,
    `  input: ${JSON.stringify(text)},`,
    `  response_format: "${s.format}",`,
    `  speed: ${s.speed},`,
    "  // Extra fields are forwarded to the server as-is.",
    ext,
    "});",
    "",
    `await writeFile("speech.${s.format}", Buffer.from(await response.arrayBuffer()));`,
  ].join("\n");
}

const GENERATORS: Record<SnippetKind, (i: SnippetInput) => string> = { curl, python, javascript };

export function generateSnippet(kind: SnippetKind, input: SnippetInput): string {
  return GENERATORS[kind](input);
}
