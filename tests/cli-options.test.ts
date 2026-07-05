import { describe, expect, it } from "vitest";

import { getCheckMode, parseArgs } from "../src/cli/options.js";

describe("parseArgs", () => {
  it("accepts diagnostics JSON output for check", () => {
    expect(parseArgs(["check", "--format", "diagnostics-json"], "/repo")).toEqual({
      ok: true,
      options: expect.objectContaining({
        command: "check",
        format: "diagnostics-json",
        json: false
      })
    });
  });

  it("accepts check analysis modes", () => {
    expect(parseArgs(["check", "--mode", "fast"], "/repo")).toEqual({
      ok: true,
      options: expect.objectContaining({
        command: "check",
        mode: "fast"
      })
    });
    expect(parseArgs(["check", "--mode", "default"], "/repo")).toEqual({
      ok: true,
      options: expect.objectContaining({
        command: "check",
        mode: "default"
      })
    });
    expect(parseArgs(["check", "--mode", "smoke"], "/repo")).toEqual({
      ok: true,
      options: expect.objectContaining({
        command: "check",
        mode: "smoke"
      })
    });
  });

  it("allows consumer smoke with smoke mode", () => {
    expect(parseArgs(["check", "--consumer-smoke", "--mode", "smoke"], "/repo")).toEqual({
      ok: true,
      options: expect.objectContaining({
        consumerSmoke: true,
        mode: "smoke"
      })
    });
  });

  it("rejects diagnostics JSON for commands other than check", () => {
    expect(parseArgs(["fix", "--format", "diagnostics-json"], "/repo")).toEqual({
      ok: false,
      help: "fix",
      message: "--format diagnostics-json is only supported by check"
    });
  });

  it("rejects mode for commands other than check", () => {
    expect(parseArgs(["fix", "--mode", "fast"], "/repo")).toEqual({
      ok: false,
      help: "fix",
      message: "--mode is only supported by check"
    });
  });

  it("rejects unsupported and missing check modes", () => {
    expect(parseArgs(["check", "--mode", "turbo"], "/repo")).toEqual({
      ok: false,
      help: "check",
      message: "Unsupported check mode: turbo"
    });
    expect(parseArgs(["check", "--mode"], "/repo")).toEqual({
      ok: false,
      help: "check",
      message: "--mode requires one of fast, default, or smoke"
    });
  });

  it("rejects consumer smoke with fast mode", () => {
    expect(parseArgs(["check", "--consumer-smoke", "--mode", "fast"], "/repo")).toEqual({
      ok: false,
      help: "check",
      message: "--consumer-smoke cannot be used with --mode fast"
    });
  });
});

describe("getCheckMode", () => {
  it("uses explicit mode first", () => {
    expect(getCheckMode({ consumerSmoke: false, mode: "fast" })).toBe("fast");
    expect(getCheckMode({ consumerSmoke: true, mode: "smoke" })).toBe("smoke");
  });

  it("maps consumer smoke to smoke mode when no explicit mode is set", () => {
    expect(getCheckMode({ consumerSmoke: true, mode: null })).toBe("smoke");
  });

  it("defaults to default mode", () => {
    expect(getCheckMode({ consumerSmoke: false, mode: null })).toBe("default");
  });
});
