import { describe, expect, test } from "bun:test";
import { readdirSync } from "node:fs";
import { join } from "node:path";
import { runCli, type Io } from "../cli";
import "../cli/commands";
import { apiDocsUrl, openCommand } from "../cli/commands/docs";
import { COMMANDS } from "../cli/registry";
import { CONFIG_DEFS } from "../config";
import { docsMarkdown } from ".";
import { DOC_PAGES } from "./docs.bundle";

describe("embedded documentation", () => {
  const md = docsMarkdown();

  test("every docs/*.md file is embedded", () => {
    const dir = join(import.meta.dir, "../../../docs");
    for (const f of readdirSync(dir).filter((n) => n.endsWith(".md"))) expect(Object.keys(DOC_PAGES)).toContain(`docs/${f}`);
    expect(md).toContain((DOC_PAGES["README.md"] as string).trim().slice(0, 40));
  });

  test("mentions every command and every config key", () => {
    for (const c of COMMANDS) expect(md).toContain(`nguomong ${c.path.join(" ")}`);
    for (const d of CONFIG_DEFS) expect(md).toContain(`\`${d.env}\``);
  });

  test("has no ANSI colors", () => {
    expect(md).not.toContain("\x1b[");
  });
});

describe("docs command", () => {
  test("`docs` prints the Markdown and exits 0", async () => {
    const out: string[] = [];
    const io: Io = { out: (t) => void out.push(t), err: () => {}, isTTY: true };
    const code = await runCli(["docs"], {}, io, { compiled: false, cwd: "/work", execDir: "/opt", isTTY: true });
    expect(code).toBe(0);
    expect(out.join("\n")).toBe(docsMarkdown());
  });

  test("API docs URL prefers BASE_URL, else the listen address", () => {
    expect(apiDocsUrl({ baseUrl: "https://tts.example.com/", host: "0.0.0.0", port: 3000 })).toBe("https://tts.example.com/api/docs");
    expect(apiDocsUrl({ host: "0.0.0.0", port: 3000 })).toBe("http://localhost:3000/api/docs");
    expect(apiDocsUrl({ host: "10.0.0.2", port: 80 })).toBe("http://10.0.0.2:80/api/docs");
  });

  test("open command per platform", () => {
    expect(openCommand("u", "darwin")).toEqual(["open", "u"]);
    expect(openCommand("u", "linux")).toEqual(["xdg-open", "u"]);
    expect(openCommand("u", "win32")[0]).toBe("cmd");
  });
});
