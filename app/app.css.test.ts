import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

type OklchColor = {
  lightness: number;
  chroma: number;
  hue: number;
};

const css = readFileSync(new URL("./app.css", import.meta.url), "utf8");

function stripComments(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, "");
}

function findClosingBrace(source: string, openIndex: number): number {
  let depth = 1;
  let i = openIndex + 1;
  while (i < source.length && depth > 0) {
    if (source[i] === "{") depth++;
    else if (source[i] === "}") depth--;
    i++;
  }
  return i - 1;
}

function findBlockBody(source: string, selector: string): string {
  const clean = stripComments(source);
  const normalizedTarget = selector.replace(/\s+/g, " ").trim();

  let i = 0;
  let headerStart = 0;
  while (i < clean.length) {
    if (clean[i] === "{") {
      const header = clean.slice(headerStart, i).replace(/\s+/g, " ").trim();
      const closeIndex = findClosingBrace(clean, i);
      if (header === normalizedTarget) {
        return clean.slice(i + 1, closeIndex);
      }
      i = closeIndex + 1;
      headerStart = i;
    } else if (clean[i] === ";") {
      headerStart = i + 1;
      i++;
    } else {
      i++;
    }
  }

  throw new Error(`Missing CSS block for selector: ${selector}`);
}

function parseDeclarations(body: string): Map<string, string> {
  const declarations = new Map<string, string>();
  for (const line of body.split(";")) {
    const colon = line.indexOf(":");
    if (colon === -1) continue;
    const property = line.slice(0, colon).trim();
    const value = line.slice(colon + 1).trim();
    if (property.startsWith("--")) {
      declarations.set(property, value);
    }
  }
  return declarations;
}

function extractBlock(source: string, selector: string): Map<string, string> {
  return parseDeclarations(findBlockBody(source, selector));
}

function parseOklch(raw: string): OklchColor {
  const match = raw.match(/^oklch\(\s*([0-9.]+)\s+([0-9.]+)\s+([0-9.]+)\s*\)$/);
  if (!match) {
    throw new Error(`Expected oklch(L C H) color, received: ${raw}`);
  }
  return {
    lightness: Number(match[1]),
    chroma: Number(match[2]),
    hue: Number(match[3]),
  };
}

function relativeLuminance(color: OklchColor): number {
  const radians = (color.hue * Math.PI) / 180;
  const a = color.chroma * Math.cos(radians);
  const b = color.chroma * Math.sin(radians);

  const lPrime = color.lightness + 0.3963377774 * a + 0.2158037573 * b;
  const mPrime = color.lightness - 0.1055613458 * a - 0.0638541728 * b;
  const sPrime = color.lightness - 0.0894841775 * a - 1.291485548 * b;

  const l = lPrime ** 3;
  const m = mPrime ** 3;
  const s = sPrime ** 3;

  const clamp = (channel: number) => Math.min(1, Math.max(0, channel));
  const red = clamp(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s);
  const green = clamp(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s);
  const blue = clamp(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s);

  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

function contrastRatio(first: OklchColor, second: OklchColor): number {
  const firstLum = relativeLuminance(first);
  const secondLum = relativeLuminance(second);
  const lighter = Math.max(firstLum, secondLum);
  const darker = Math.min(firstLum, secondLum);
  return (lighter + 0.05) / (darker + 0.05);
}

function getToken(tokens: Map<string, string>, name: string): OklchColor {
  const value = tokens.get(name);
  if (!value) {
    throw new Error(`Missing CSS token: ${name}`);
  }
  return parseOklch(value);
}

const PINK_TEXT_TOKENS = [
  "--foreground",
  "--card-foreground",
  "--popover-foreground",
  "--secondary-foreground",
  "--muted-foreground",
  "--accent-foreground",
  "--sidebar-foreground",
  "--sidebar-accent-foreground",
  "--primary",
  "--sidebar-primary",
];

const CONTRAST_PAIRS: [string, string][] = [
  ["--foreground", "--background"],
  ["--card-foreground", "--card"],
  ["--popover-foreground", "--popover"],
  ["--secondary-foreground", "--secondary"],
  ["--muted-foreground", "--background"],
  ["--muted-foreground", "--muted"],
  ["--accent-foreground", "--accent"],
  ["--sidebar-foreground", "--sidebar"],
  ["--sidebar-accent-foreground", "--sidebar-accent"],
  ["--primary", "--background"],
  ["--primary-foreground", "--primary"],
  ["--sidebar-primary-foreground", "--sidebar-primary"],
];

const EXPECTED_PROSE_VAR_TOKENS: Record<string, string> = {
  "--tw-prose-body": "var(--foreground)",
  "--tw-prose-headings": "var(--foreground)",
  "--tw-prose-lead": "var(--muted-foreground)",
  "--tw-prose-links": "var(--primary)",
  "--tw-prose-bold": "var(--foreground)",
  "--tw-prose-counters": "var(--muted-foreground)",
  "--tw-prose-bullets": "var(--muted-foreground)",
  "--tw-prose-quotes": "var(--foreground)",
  "--tw-prose-captions": "var(--muted-foreground)",
  "--tw-prose-kbd": "var(--foreground)",
  "--tw-prose-code": "var(--foreground)",
  "--tw-prose-invert-body": "var(--foreground)",
  "--tw-prose-invert-headings": "var(--foreground)",
  "--tw-prose-invert-lead": "var(--muted-foreground)",
  "--tw-prose-invert-links": "var(--primary)",
  "--tw-prose-invert-bold": "var(--foreground)",
  "--tw-prose-invert-counters": "var(--muted-foreground)",
  "--tw-prose-invert-bullets": "var(--muted-foreground)",
  "--tw-prose-invert-quotes": "var(--foreground)",
  "--tw-prose-invert-captions": "var(--muted-foreground)",
  "--tw-prose-invert-kbd": "var(--foreground)",
  "--tw-prose-invert-code": "var(--foreground)",
};

const PROSE_PRE_BG: OklchColor = { lightness: 0.269, chroma: 0, hue: 0 };

describe("pink text theme tokens in app/app.css", () => {
  const lightTokens = extractBlock(css, ":root");
  const darkTokens = extractBlock(css, ".dark");
  const utilitiesLayer = findBlockBody(css, "@layer utilities");
  const proseTokens = extractBlock(utilitiesLayer, ".prose, .prose-neutral");

  it("uses pink OKLCH hues with visible chroma for all light-mode text tokens", () => {
    for (const token of PINK_TEXT_TOKENS) {
      const color = getToken(lightTokens, token);
      expect(
        color.chroma,
        `${token} should have visible chroma`
      ).toBeGreaterThan(0.08);
      expect(color.hue, `${token} hue should be pink`).toBeGreaterThanOrEqual(
        335
      );
      expect(color.hue, `${token} hue should be pink`).toBeLessThanOrEqual(360);
    }
  });

  it("uses pink OKLCH hues with visible chroma for all dark-mode text tokens", () => {
    for (const token of PINK_TEXT_TOKENS) {
      const color = getToken(darkTokens, token);
      expect(
        color.chroma,
        `${token} should have visible chroma`
      ).toBeGreaterThan(0.08);
      expect(color.hue, `${token} hue should be pink`).toBeGreaterThanOrEqual(
        335
      );
      expect(color.hue, `${token} hue should be pink`).toBeLessThanOrEqual(360);
    }
  });

  it("maintains WCAG AA contrast (>= 4.5:1) for light-mode text pairs", () => {
    for (const [textToken, surfaceToken] of CONTRAST_PAIRS) {
      const ratio = contrastRatio(
        getToken(lightTokens, textToken),
        getToken(lightTokens, surfaceToken)
      );
      expect(
        ratio,
        `${textToken} on ${surfaceToken} contrast (${ratio.toFixed(2)})`
      ).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("maintains WCAG AA contrast (>= 4.5:1) for dark-mode text pairs", () => {
    for (const [textToken, surfaceToken] of CONTRAST_PAIRS) {
      const ratio = contrastRatio(
        getToken(darkTokens, textToken),
        getToken(darkTokens, surfaceToken)
      );
      expect(
        ratio,
        `${textToken} on ${surfaceToken} contrast (${ratio.toFixed(2)})`
      ).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("wires .prose and .prose-neutral tokens inside @layer utilities to pink text colors", () => {
    for (const [token, expected] of Object.entries(EXPECTED_PROSE_VAR_TOKENS)) {
      expect(proseTokens.get(token), `${token} mapping`).toBe(expected);
    }

    for (const token of ["--tw-prose-pre-code", "--tw-prose-invert-pre-code"]) {
      const color = getToken(proseTokens, token);
      expect(
        color.chroma,
        `${token} should have visible chroma`
      ).toBeGreaterThan(0.08);
      expect(color.hue, `${token} hue should be pink`).toBeGreaterThanOrEqual(
        335
      );
      expect(color.hue, `${token} hue should be pink`).toBeLessThanOrEqual(360);
      const ratio = contrastRatio(color, PROSE_PRE_BG);
      expect(
        ratio,
        `${token} on dark pre background contrast (${ratio.toFixed(2)})`
      ).toBeGreaterThanOrEqual(4.5);
    }
  });
});
