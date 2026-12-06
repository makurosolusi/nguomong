import { describe, expect, test } from "bun:test";
import { CliError } from "./registry";
import { confirm, password, readStdinSecret } from "./prompt";

describe("confirm", () => {
  test("--yes passes without asking", () => {
    expect(confirm("Delete?", { yes: true, isTTY: false })).toBe(true);
  });

  test("no terminal and no --yes fails with exit 2 and names --yes", () => {
    try {
      confirm("Delete?", { isTTY: false, ask: () => "y" });
      throw new Error("did not throw");
    } catch (e) {
      expect(e).toBeInstanceOf(CliError);
      expect((e as CliError).exitCode).toBe(2);
      expect((e as CliError).message).toContain("--yes");
    }
  });

  test("on a terminal only y/yes confirm", () => {
    const answer = (a: string | null) => confirm("Go?", { isTTY: true, ask: () => a });
    expect(answer("y")).toBe(true);
    expect(answer("YES")).toBe(true);
    expect(answer("n")).toBe(false);
    expect(answer("")).toBe(false);
    expect(answer(null)).toBe(false);
  });
});

describe("password", () => {
  test("refuses to run without a terminal (exit 2)", () => {
    try {
      password("Password", { isTTY: false });
      throw new Error("did not throw");
    } catch (e) {
      expect(e).toBeInstanceOf(CliError);
      expect((e as CliError).message).toContain("needs a terminal");
      expect((e as CliError).exitCode).toBe(2);
    }
  });
});

describe("readStdinSecret", () => {
  test("strips exactly one trailing newline", async () => {
    expect(await readStdinSecret(async () => "s3cret\n")).toBe("s3cret");
    expect(await readStdinSecret(async () => "s3cret\r\n")).toBe("s3cret");
    expect(await readStdinSecret(async () => "a b \n\n")).toBe("a b \n");
  });

  test("empty stdin is a usage error", async () => {
    await expect(readStdinSecret(async () => "\n")).rejects.toMatchObject({ exitCode: 2 });
  });
});
