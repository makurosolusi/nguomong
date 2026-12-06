import { describe, expect, test } from "bun:test";
import { runCli, type Io } from "..";
import "."; // registers every command
import { COMMANDS } from "../registry";
import { completionScript, SHELLS } from "./completion";

const topWords = [...new Set(COMMANDS.map((c) => c.path[0] as string))];

describe("completion scripts", () => {
  for (const shell of SHELLS) {
    test(`${shell} lists every command, subcommands and flags`, () => {
      const s = completionScript(shell);
      for (const w of topWords) expect(s).toContain(w);
      for (const w of ["status", "pull", "backup", "restore", "bash", "powershell"]) expect(s).toContain(w);
      for (const f of ["port", "data-dir", "json", "no-color", "docs", "yes", "open", "reveal"]) expect(s).toContain(f);
      expect(s).toContain("nguomong");
    });
  }

  test("each shell has its own registration syntax", () => {
    expect(completionScript("bash")).toContain("complete -F _nguomong nguomong");
    expect(completionScript("zsh")).toMatch(/^#compdef nguomong/);
    expect(completionScript("fish")).toContain("complete -c nguomong");
    expect(completionScript("powershell")).toContain("Register-ArgumentCompleter");
  });

  test("CLI prints a script, and an unknown shell is a usage error", async () => {
    const out: string[] = [];
    const err: string[] = [];
    const io: Io = { out: (t) => void out.push(t), err: (t) => void err.push(t), isTTY: false };
    const ctx = { compiled: false, cwd: "/work", execDir: "/opt", isTTY: false };
    expect(await runCli(["completion", "fish"], {}, io, ctx)).toBe(0);
    expect(out.join("\n")).toBe(completionScript("fish"));
    expect(await runCli(["completion", "tcsh"], {}, io, ctx)).toBe(2);
    expect(err.join("\n")).toContain("unknown shell");
  });
});
