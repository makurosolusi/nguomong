import { describe, expect, test } from "bun:test";
import { parseArgs, suggest, UsageError, type FlagSpec, type FlagValue } from "./args";

const specs: FlagSpec[] = [
  { name: "port", long: "port", short: "p", type: "string" },
  { name: "host", long: "host", short: "H", type: "string" },
  { name: "quiet", long: "quiet", short: "q", type: "bool" },
  { name: "yes", long: "yes", short: "y", type: "bool" },
  { name: "color", long: "color", type: "bool" },
  { name: "env", long: "env", short: "e", type: "string", repeatable: true },
];

describe("parseArgs", () => {
  const cases: [string, string[], Record<string, FlagValue>, string[]][] = [
    ["--flag value", ["--port", "80"], { port: "80" }, []],
    ["--flag=value", ["--port=80"], { port: "80" }, []],
    ["-p value", ["-p", "80"], { port: "80" }, []],
    ["-pvalue", ["-p80"], { port: "80" }, []],
    ["-p=value", ["-p=80"], { port: "80" }, []],
    ["bool cluster", ["-qy"], { quiet: true, yes: true }, []],
    ["bool cluster ending in value flag", ["-qp", "80"], { quiet: true, port: "80" }, []],
    ["--no-x", ["--no-color"], { color: false }, []],
    ["--x=false", ["--color=false"], { color: false }, []],
    ["repeatable", ["-e", "a", "--env=b"], { env: ["a", "b"] }, []],
    ["last wins", ["-p", "1", "-p", "2"], { port: "2" }, []],
    ["positionals mixed", ["serve", "-q", "x"], { quiet: true }, ["serve", "x"]],
    ["-- terminator", ["-q", "--", "--port", "-y"], { quiet: true }, ["--port", "-y"]],
    ["lone dash is positional", ["-"], {}, ["-"]],
    ["value may start with dash", ["--host", "-weird"], { host: "-weird" }, []],
  ];
  for (const [name, argv, values, positionals] of cases) {
    test(name, () => {
      const r = parseArgs(argv, specs);
      expect(r.values).toEqual(values);
      expect(r.positionals).toEqual(positionals);
    });
  }

  test("unknown long flag suggests the closest", () => {
    expect(() => parseArgs(["--prt", "1"], specs)).toThrow("unknown flag --prt. Did you mean --port?");
    expect(() => parseArgs(["--qiet"], specs)).toThrow("Did you mean --quiet?");
  });

  test("unknown flag without a near match has no suggestion", () => {
    expect(() => parseArgs(["--zzzzzzzz"], specs)).toThrow(/^unknown flag --zzzzzzzz$/);
  });

  test("usage errors carry exit code 2", () => {
    for (const argv of [["--nope"], ["--port"], ["-p"], ["--no-color=1"], ["--color=maybe"], ["-Z"]]) {
      try {
        parseArgs(argv, specs);
        throw new Error(`no error for ${argv.join(" ")}`);
      } catch (e) {
        expect(e).toBeInstanceOf(UsageError);
        expect((e as UsageError).exitCode).toBe(2);
      }
    }
  });

  test("lenient skips unknown flags", () => {
    expect(parseArgs(["--nope", "-Z", "-p", "1"], specs, { lenient: true }).values).toEqual({ port: "1" });
  });

  test("suggest", () => {
    expect(suggest("sevre", ["serve", "env"])).toBe("serve");
    expect(suggest("qqqqq", ["serve"])).toBeUndefined();
  });
});
