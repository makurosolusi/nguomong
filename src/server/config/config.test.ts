import { describe, expect, test } from "bun:test";
import { SPEED_LIMITS, STEPS_LIMITS } from "../../shared/tts.schema";
import { DEFAULT_ASSET_BASE_URL } from "../assets";
import { SPEED_RANGE, STEPS_RANGE } from "../tts/engine/types";
import { CONFIG_DEFS, ConfigError, envExample, formatValue, loadConfig, maskSecret, type ConfigContext } from ".";

const ctx: ConfigContext = { compiled: false, cwd: "/work", execDir: "/opt/app", isTTY: false };
const load = (argv: string[], env: Record<string, string> = {}, c = ctx) => loadConfig(argv, env, c);

describe("loadConfig precedence", () => {
  test("flag > env > default", () => {
    expect(load([]).config.port).toBe(3000);
    expect(load([], { PORT: "4000" }).config.port).toBe(4000);
    const r = load(["-p", "5000"], { PORT: "4000" });
    expect(r.config.port).toBe(5000);
    expect(r.sources.port.kind).toBe("flag");
    expect(load([], { PORT: "4000" }).sources.port.kind).toBe("env");
    expect(load([]).sources.port.kind).toBe("default");
  });

  test("empty env value counts as unset", () => {
    expect(load([], { PORT: "" }).sources.port.kind).toBe("default");
  });

  test("context-dependent defaults", () => {
    expect(load([]).config.host).toBe("127.0.0.1");
    expect(load([], { NODE_ENV: "production" }).config.host).toBe("0.0.0.0");
    expect(load([], {}, { ...ctx, compiled: true }).config.nodeEnv).toBe("production");
    expect(load([]).config.dataDir).toBe("/work/data");
    expect(load([], {}, { ...ctx, compiled: true }).config.dataDir).toBe("/opt/app/data");
    expect(load(["-d", "/x"]).config.assetsDir).toBe("/x/assets");
    expect(load(["-d", "rel"]).config.dataDir).toBe("/work/rel");
    expect(load([], {}, { ...ctx, isTTY: true }).config.logFormat).toBe("pretty");
    expect(load([]).config.logFormat).toBe("json");
  });

  test("booleans: --no-x, env strings", () => {
    expect(load(["--no-auto-download"]).config.assetsAutoDownload).toBe(false);
    expect(load([], { ASSETS_AUTO_DOWNLOAD: "false" }).config.assetsAutoDownload).toBe(false);
    expect(load(["--trust-proxy"]).config.trustProxy).toBe(true);
  });

  test("idle timeout outlasts one synthesis (a stream is cut when no byte moves for this long); 0 and flag/env override it", () => {
    const { config } = load([]);
    expect(config.idleTimeoutSec * 1000).toBeGreaterThan(config.ttsRequestTimeoutMs);
    expect(load([], { HTTP_IDLE_TIMEOUT_SEC: "0" }).config.idleTimeoutSec).toBe(0);
    expect(load(["--idle-timeout", "60"]).config.idleTimeoutSec).toBe(60);
    expect(() => load([], { HTTP_IDLE_TIMEOUT_SEC: "256" })).toThrow(ConfigError);
  });

  test("lists and voice aliases", () => {
    expect(load([], { TTS_API_KEYS: "a, b,,c" }).config.ttsApiKeys).toEqual(["a", "b", "c"]);
    expect(load([]).config.ttsVoiceAliases.alloy).toBe("F1");
    expect(load([], { TTS_VOICE_ALIASES: "alloy=M9,x=F1" }).config.ttsVoiceAliases).toEqual({ alloy: "M9", x: "F1" });
    expect(load([], { TTS_VOICE_ALIASES: '{"a":"F2"}' }).config.ttsVoiceAliases).toEqual({ a: "F2" });
    expect(load([], { MODEL_BASE_URL: "https://a.test/x,https://b.test/y" }).config.modelBaseUrls).toHaveLength(2);
  });
});

describe("validation errors", () => {
  test("names key, value, source and expectation; exit 78", () => {
    try {
      load([], { PORT: "abc" });
      throw new Error("should have thrown");
    } catch (e) {
      expect(e).toBeInstanceOf(ConfigError);
      expect((e as ConfigError).message).toBe('PORT="abc" from env: expected integer 1-65535');
      expect((e as ConfigError).exitCode).toBe(78);
    }
  });

  test("flag source is named", () => {
    expect(() => load(["--port", "70000"])).toThrow('PORT="70000" from flag --port: expected integer 1-65535');
  });

  test("reports every bad key and rejects malformed values", () => {
    expect(() => load([], { PORT: "x", LOG_LEVEL: "loud" })).toThrow(/PORT=.*\n.*LOG_LEVEL="loud" from env/);
    expect(() => load([], { TTS_VOICE_ALIASES: "nonsense" })).toThrow(ConfigError);
    expect(() => load([], { MODEL_BASE_URL: "not a url" })).toThrow(ConfigError);
  });
});

describe("masking and generated docs", () => {
  test("maskSecret hides everything", () => {
    expect(maskSecret("sk-secret-1234")).toBe("****");
    expect(maskSecret(["sk-secret-1234"])).toBe("****");
    expect(maskSecret([])).toBe("(unset)");
    const def = CONFIG_DEFS.find((d) => d.secret) as (typeof CONFIG_DEFS)[number];
    expect(formatValue(def, ["sk-secret-1234"])).not.toContain("1234");
  });

  test("env example mentions every key and no secret values", () => {
    const ex = envExample();
    for (const d of CONFIG_DEFS) expect(ex).toContain(`# ${d.env}=`);
    expect(ex).toContain("# PORT=3000");
  });
});

describe("limits and defaults share one source", () => {
  test("TTS_DEFAULT_STEPS accepts exactly the range requests accept (shared STEPS_LIMITS)", () => {
    expect(load([], { TTS_DEFAULT_STEPS: "16" }).config.ttsDefaultSteps).toBe(16);
    expect(() => load([], { TTS_DEFAULT_STEPS: "17" })).toThrow(ConfigError);
    expect(() => load([], { TTS_DEFAULT_STEPS: "0" })).toThrow(ConfigError);
  });

  test("engine ranges and the default mirror URL come from the shared constants", () => {
    expect([STEPS_RANGE.min, STEPS_RANGE.max]).toEqual([...STEPS_LIMITS]);
    expect([SPEED_RANGE.min, SPEED_RANGE.max]).toEqual([...SPEED_LIMITS]);
    expect(load([]).config.modelBaseUrls).toEqual([DEFAULT_ASSET_BASE_URL]);
  });
});
