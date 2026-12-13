import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import path from "path";
import { getConnectSrc } from "./csp";

describe("CSP connect-src", () => {
  it("wersja web łączy się tylko z sobą i tabelą kursów NBP", () => {
    expect([...getConnectSrc(false)].sort()).toEqual(["'self'", "https://api.nbp.pl"].sort());
  });

  it("nie zawiera hostów Google/Firebase ani usuniętych hostów AI", () => {
    for (const list of [getConnectSrc(false), getConnectSrc(true)]) {
      expect(list.some((host) => /google|firebase|gstatic/i.test(host))).toBe(false);
      for (const host of ["https://api.anthropic.com", "http://localhost:11434", "http://127.0.0.1:11434"]) {
        expect(list).not.toContain(host);
      }
    }
  });

  it("hosty GitHub tylko w aplikacji desktopowej", () => {
    expect(getConnectSrc(false)).not.toContain("https://api.github.com");
    expect(getConnectSrc(true)).toContain("https://api.github.com");
  });
});

describe("CSP serwera (SEC-13)", () => {
  const server = readFileSync(path.resolve(__dirname, "../../server.ts"), "utf-8");
  const lineWith = (key: string) => server.split("\n").find((l) => l.includes(key))!;

  it("nie dopuszcza 'unsafe-inline' dla skryptów", () => {
    expect(lineWith("scriptSrc:")).not.toContain("unsafe-inline");
  });

  it("skrypty, ramki i obrazy nie pochodzą z zewnętrznych hostów", () => {
    expect(lineWith("scriptSrc:")).toBe(`        scriptSrc: ["'self'"],`);
    expect(lineWith("frameSrc:")).toContain("'none'");
    expect(lineWith("imgSrc:")).not.toMatch(/https:/);
  });
});
