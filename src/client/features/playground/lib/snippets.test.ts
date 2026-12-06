import { describe, expect, test } from "bun:test";
import { DEFAULT_SETTINGS, loadSettings } from "./settings";
import { generateSnippet } from "./snippets";

const base = {
  baseUrl: "http://localhost:3000",
  text: "It's \"quoted\"",
  settings: { ...DEFAULT_SETTINGS, voice: "M2" as const, speed: 1.25, seed: 42, lang: "id" },
  authRequired: false,
};

describe("snippets", () => {
  test("curl reflects settings, base url and escapes single quotes", () => {
    const s = generateSnippet("curl", base);
    expect(s).toContain("curl http://localhost:3000/v1/audio/speech");
    expect(s).toContain('"voice": "M2"');
    expect(s).toContain('"speed": 1.25');
    expect(s).toContain('"seed": 42');
    expect(s).toContain("It'\\''s");
    expect(s).not.toContain("Authorization");
    expect(s).toContain("-o speech.wav");
  });

  test("curl adds a bearer header only when auth is required", () => {
    expect(generateSnippet("curl", { ...base, authRequired: true })).toContain("Authorization: Bearer $NGUOMONG_API_KEY");
  });

  test("python uses the OpenAI SDK with extra_body and streaming helper", () => {
    const s = generateSnippet("python", base);
    expect(s).toContain('base_url="http://localhost:3000/v1"');
    expect(s).toContain('voice="M2"');
    expect(s).toContain('"lang": "id"');
    expect(s).toContain("with_streaming_response");
    const plain = generateSnippet("python", { ...base, settings: { ...base.settings, stream: false } });
    expect(plain).not.toContain("with_streaming_response");
    expect(plain).toContain("write_to_file");
  });

  test("javascript omits seed when random and reads the key from env when required", () => {
    const s = generateSnippet("javascript", { ...base, settings: { ...base.settings, seed: null }, authRequired: true });
    expect(s).not.toContain("seed");
    expect(s).toContain("process.env.NGUOMONG_API_KEY");
    expect(s).toContain('baseURL: "http://localhost:3000/v1"');
  });
});

describe("settings", () => {
  test("loadSettings repairs invalid saved fields individually", () => {
    const saved = JSON.stringify({ voice: "ZZ", speed: 9, steps: 12, format: "pcm", seed: 1.5 });
    const s = loadSettings({ getItem: () => saved });
    expect(s.voice).toBe(DEFAULT_SETTINGS.voice);
    expect(s.speed).toBe(DEFAULT_SETTINGS.speed);
    expect(s.steps).toBe(12);
    expect(s.format).toBe("pcm");
    expect(s.seed).toBeNull();
  });

  test("loadSettings survives corrupt JSON", () => {
    expect(loadSettings({ getItem: () => "{nope" })).toEqual(DEFAULT_SETTINGS);
  });
});
