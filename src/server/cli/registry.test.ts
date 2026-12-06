import { afterAll, describe, expect, test } from "bun:test";
import { runCli, type Io } from ".";
import { COMMANDS, addCommand, getHandler } from "./registry";

const PATH = ["addcmd-probe", "ping"];

afterAll(() => {
  const i = COMMANDS.findIndex((c) => c.path.join(" ") === PATH.join(" "));
  if (i >= 0) COMMANDS.splice(i, 1);
});

describe("addCommand", () => {
  test("a self-registered command is listed, parsed and executed", async () => {
    addCommand({ path: PATH, summary: "Probe", usage: "<word>", minArgs: 1, maxArgs: 1 }, ({ args, io }) => io.out(`pong ${args[0]}`));
    expect(COMMANDS.some((c) => c.path.join(" ") === PATH.join(" "))).toBe(true);
    expect(getHandler(PATH)).toBeDefined();

    const out: string[] = [];
    const io: Io = { out: (t) => void out.push(t), err: () => {}, isTTY: false };
    const code = await runCli([...PATH, "hi"], {}, io, { compiled: false, cwd: "/work", execDir: "/opt", isTTY: false });
    expect(code).toBe(0);
    expect(out).toEqual(["pong hi"]);
  });

  test("registering the same path twice throws", () => {
    expect(() => addCommand({ path: PATH, summary: "Again" }, () => {})).toThrow("already registered");
  });

  test("commands/index.ts loads every Phase 1 command file", async () => {
    await import("./commands");
    for (const p of [["assets", "status"], ["env", "list"], ["tts", "say"]]) expect(getHandler(p)).toBeDefined();
  });
});
