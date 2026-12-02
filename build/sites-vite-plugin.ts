import { access, cp, mkdir, rm } from "node:fs/promises";
import { resolve } from "node:path";
import type { Plugin } from "vite";
import { copyReleaseMigrations } from "./release-migrations.ts";
import { writeRouteEntries } from "./route-entries-vite-plugin.ts";

export { SITE_ROUTE_ENTRIES, writeRouteEntries, routeEntriesPlugin } from "./route-entries-vite-plugin.ts";

async function exists(path: string): Promise<boolean> {
  try {
    await access(path);
    return true;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return false;
    }
    throw error;
  }
}

// Legacy OpenAI Sites packaging plugin; standalone Cloudflare builds use routeEntriesPlugin() directly.
export function sites(): Plugin {
  let root = process.cwd();

  return {
    name: "sites",
    apply: "build",
    configResolved(config) {
      root = config.root;
    },
    async closeBundle() {
      const outputDirectory = resolve(root, "dist", ".openai");
      const hostingConfig = resolve(root, ".openai", "hosting.json");
      const drizzleSource = resolve(root, "drizzle");

      await rm(outputDirectory, { recursive: true, force: true });
      await mkdir(outputDirectory, { recursive: true });

      if (await exists(hostingConfig)) {
        await cp(hostingConfig, resolve(outputDirectory, "hosting.json"));
      }
      if (await exists(drizzleSource)) {
        await copyReleaseMigrations(root, resolve(outputDirectory, "drizzle"));
      }
      await writeRouteEntries(root);
    },
  };
}
