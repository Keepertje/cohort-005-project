import * as fs from "node:fs";
import * as path from "node:path";
import * as sandcastle from "@ai-hero/sandcastle";

export const outputDir = (): string => process.env.OUTPUT_DIR ?? "/tmp";

export const required = (name: string): string => {
  const value = process.env[name];
  if (!value) {
    console.error(`Missing required env var: ${name}`);
    process.exit(1);
  }
  return value;
};

export const writeJson = (filename: string, value: unknown): void => {
  fs.mkdirSync(outputDir(), { recursive: true });
  fs.writeFileSync(
    path.join(outputDir(), filename),
    JSON.stringify(value, null, 2)
  );
};

// The one agent every factory workflow runs. It uses OpenCode with Google Vertex
// AI authenticated via Application Default Credentials (GOOGLE_APPLICATION_CREDENTIALS).
// Override the model with VERTEX_MODEL if needed.
//
// Sandcastle runs every agent non-interactively with permission checks skipped.
export const factoryAgent = () =>
  sandcastle.opencode(
    process.env.VERTEX_MODEL || "google-vertex/gemini-4-neon",
    {
      env: {
        GOOGLE_CLOUD_PROJECT: required("GOOGLE_CLOUD_PROJECT"),
        GOOGLE_CLOUD_LOCATION: required("GOOGLE_CLOUD_LOCATION"),
        GOOGLE_APPLICATION_CREDENTIALS: required(
          "GOOGLE_APPLICATION_CREDENTIALS"
        ),
      },
    }
  );
