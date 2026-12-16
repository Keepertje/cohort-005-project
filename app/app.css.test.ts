import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

type OklchColor = {
  lightness: number;
  chroma: number;
  hue: number;
};

const css = readFileSync(new URL("./app.css", import.meta.url), "utf8");

function extractBlock(source: string, selector: string): Map<string, string> {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = source.match(new RegExp(`${escaped}\\s*\\{([^}]*)\\}`));
  if (!match) {
    throw new Error(`Missing CSS block for selector: ${selector}`);
  }

  const declarations = new Map<string, string>();
  for (const line of match[1].split(";")) {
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

describe("pink text theme tokens in app/app.css", () => {
  const lightTokens = extractBlock(css, ":root");
  const darkTokens = extractBlock(css, ".dark");
  const proseTokens = extractBlock(css, ".prose");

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

  it("wires .prose typography tokens to the pink foreground variables in light and dark modes", () => {
    expect(proseTokens.get("--tw-prose-body")).toBe("var(--foreground)");
    expect(proseTokens.get("--tw-prose-headings")).toBe("var(--foreground)");
    expect(proseTokens.get("--tw-prose-lead")).toBe("var(--muted-foreground)");
    expect(proseTokens.get("--tw-prose-links")).toBe("var(--primary)");
    expect(proseTokens.get("--tw-prose-invert-body")).toBe("var(--foreground)");
    expect(proseTokens.get("--tw-prose-invert-headings")).toBe(
      "var(--foreground)"
    );
    expect(proseTokens.get("--tw-prose-invert-lead")).toBe(
      "var(--muted-foreground)"
    );
    expect(proseTokens.get("--tw-prose-invert-links")).toBe("var(--primary)");
  });
});
