import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";

import { describe, expect, it } from "vitest";

import { COLOUR_TOKENS, TEXT_PAIRS } from "@/lib/design/tokens";

const SRC = join(__dirname, "..");
const css = readFileSync(join(__dirname, "globals.css"), "utf8");

/** The --fo-* declarations of the first block whose selector is exactly `selector`. */
function block(selector: string): Record<string, string> {
  const escaped = selector.replace(/[.\\]/g, (c) => "\\" + c);
  const start = css.search(new RegExp(`^${escaped} \\{`, "m"));
  if (start < 0) throw new Error(`no ${selector} block`);
  const body = css.slice(css.indexOf("{", start) + 1, css.indexOf("\n}", start));
  const vars: Record<string, string> = {};
  for (const m of body.matchAll(/--fo-([a-z0-9-]+):\s*([^;]+);/g)) vars[m[1]] = m[2].trim();
  return vars;
}

const rootOnly = block(":root");
const darkOnly = block(".dark");
const shared = block(":root,\n.dark");
const light = { ...rootOnly, ...shared };
const dark = { ...rootOnly, ...darkOnly, ...shared };

function resolve(theme: Record<string, string>, name: string, depth = 0): string {
  const value = theme[name];
  if (value === undefined) throw new Error(`--fo-${name} is not defined`);
  const alias = /^var\(--fo-([a-z0-9-]+)\)$/.exec(value);
  if (alias) {
    if (depth > 8) throw new Error(`alias loop at ${name}`);
    return resolve(theme, alias[1], depth + 1);
  }
  return value;
}

function luminance(hex: string): number {
  const h = hex.replace("#", "");
  const full = h.length === 3 ? [...h].map((c) => c + c).join("") : h.slice(0, 6);
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16) / 255);
  const lin = (c: number) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

describe("design tokens", () => {
  it.each(COLOUR_TOKENS.map((t) => t.name))("%s has a hex value in light and dark", (name) => {
    expect(resolve(light, name)).toMatch(/^#[0-9a-f]{3,8}$/i);
    expect(resolve(dark, name)).toMatch(/^#[0-9a-f]{3,8}$/i);
  });

  it.each(COLOUR_TOKENS.map((t) => t.name))("%s is exposed to Tailwind", (name) => {
    expect(css).toContain(`--color-${name}: var(--fo-${name});`);
  });

  it.each(TEXT_PAIRS)("%s on %s keeps 4.5:1 in both themes", (text, bg) => {
    for (const theme of [light, dark]) {
      const ratio = contrast(resolve(theme, text), resolve(theme, bg));
      expect(ratio, `${text} on ${bg}: ${ratio.toFixed(2)}`).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("declares tokens that point at other tokens on both themes", () => {
    // A var() in a custom property is resolved where it is declared, so an alias
    // declared on :root alone would hand .dark the light value.
    const misplaced = Object.entries({ ...rootOnly, ...darkOnly })
      .filter(([, v]) => v.startsWith("var(--fo-"))
      .map(([k]) => k);
    expect(misplaced).toEqual([]);
  });

  it("keeps the logo red exactly", () => {
    expect(rootOnly["carmine-500"]).toBe("#d41f26");
  });
});

/** Colour palettes that are document content, not interface: the text and
 *  highlight colours a writer picks, and collaborators' cursor colours. */
const HEX_ALLOWED = new Set([
  "components/editor/FormattingControls.tsx",
  "lib/collab/color.ts",
  // A document's paragraph styles: content colours, printed as chosen.
  "lib/editor/styles.ts",
  "lib/design/tokens.ts",
]);

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return /\.(tsx?|css)$/.test(name) && !/\.test\./.test(name) && name !== "globals.css" ? [path] : [];
  });
}

describe("components use tokens, not raw colours", () => {
  it("no hex colour outside globals.css and the content palettes", () => {
    const offenders = sourceFiles(SRC)
      .map((path) => relative(SRC, path).replaceAll("\\", "/"))
      .filter((rel) => !HEX_ALLOWED.has(rel))
      .filter((rel) => /(["'`\s:(])#(?:[0-9a-f]{6}|[0-9a-f]{8}|[0-9a-f]{3})\b/i.test(readFileSync(join(SRC, rel), "utf8")));
    expect(offenders).toEqual([]);
  });
});
