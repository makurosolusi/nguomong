// Markdown embedded as text so the compiled binary carries its own documentation.
// Add every new docs/*.md here too; docs.test.ts fails when one is missing.
import readme from "../../../README.md" with { type: "text" };
import api from "../../../docs/api.md" with { type: "text" };
import benchmarks from "../../../docs/benchmarks.md" with { type: "text" };
import cloudflare from "../../../docs/cloudflare.md" with { type: "text" };
import configuration from "../../../docs/configuration.md" with { type: "text" };
import deploy from "../../../docs/deploy.md" with { type: "text" };

/** Embedded hand-written pages, in reading order. Keys are repo-relative paths. */
export const DOC_PAGES: Record<string, string> = {
  "README.md": readme,
  "docs/configuration.md": configuration,
  "docs/api.md": api,
  "docs/deploy.md": deploy,
  "docs/cloudflare.md": cloudflare,
  "docs/benchmarks.md": benchmarks,
};
