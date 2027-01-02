import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import path from "path";
import { getConnectSrc, getCspDirectives, getCspMetaContent, getStaticHostHeaders } from "./csp";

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

describe("dyrektywy CSP (SEC-13)", () => {
  it("skrypty, ramki i obrazy nie pochodzą z zewnętrznych hostów", () => {
    for (const directives of [getCspDirectives(false), getCspDirectives(true)]) {
      expect(directives.scriptSrc).toEqual(["'self'"]);
      expect(directives.frameSrc).toEqual(["'none'"]);
      expect(directives.imgSrc.join(" ")).not.toMatch(/https?:/);
    }
  });

  it("serwer i zbudowany index.html używają wspólnych dyrektyw", () => {
    const read = (file: string) => readFileSync(path.resolve(__dirname, "../..", file), "utf-8");
    expect(read("server.ts")).toContain('directives: getCspDirectives(process.env.IS_ELECTRON === "true")');
    expect(read("vite.config.ts")).toContain("content: getCspMetaContent()");
  });

  it("znacznik <meta> zapisuje dyrektywy w składni CSP", () => {
    const meta = getCspMetaContent();
    expect(meta).toContain("script-src 'self';");
    expect(meta).toContain("object-src 'none'");
    expect(meta).toMatch(/connect-src 'self' https:\/\/api\.nbp\.pl/);
  });
});

describe("nagłówki hostingu statycznego (_headers)", () => {
  const headers = getStaticHostHeaders();

  it("zabraniają osadzania Saldo w ramce i łączą tylko z NBP", () => {
    expect(headers).toMatch(/^\/\*\n {2}Content-Security-Policy: /);
    expect(headers).toContain("frame-ancestors 'none'");
    expect(headers).toContain("connect-src 'self' https://api.nbp.pl;");
    expect(headers).not.toContain("github");
  });

  it("mieszczą się w limicie 2000 znaków na linię (Cloudflare Pages)", () => {
    expect(Math.max(...headers.split("\n").map((line) => line.length))).toBeLessThan(2000);
  });
});
