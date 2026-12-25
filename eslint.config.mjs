import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";
import importPlugin from "eslint-plugin-import";

// Project rules are enforced here as lint rules rather than written as prose.
// `no-restricted-syntax` / `no-restricted-imports` options do not merge across
// config blocks, so each scope lists every selector that applies to it.

const NO_HARDCODED_TIMEZONE = {
  selector:
    "Literal[value=/^(Africa|America|Antarctica|Asia|Atlantic|Australia|Europe|Indian|Pacific|Etc)\\/[A-Za-z_+-]+$/]",
  message:
    "Use APP_TIMEZONE from lib/timezone.ts instead of a hardcoded IANA time zone.",
};

const ADAPTER_MUST_RETHROW = {
  selector: "CatchClause:not(:has(ThrowStatement))",
  message:
    "Adapters must not swallow errors: a run that succeeds cancels every showtime it did not see. Rethrow; only a page the source no longer serves may be skipped (isMissingPageError from lib/ingest/core/http.ts). For unparseable URLs use parseUrl from lib/ingest/core/url.ts.",
};

const PRISMA_WRITE_METHODS =
  "/^(create|createMany|createManyAndReturn|update|updateMany|updateManyAndReturn|upsert|delete|deleteMany)$/";

const PUBLIC_READ_ONLY = [
  {
    selector: `CallExpression[callee.property.name=${PRISMA_WRITE_METHODS}][callee.object.object.name='prisma']`,
    message:
      "Public pages and public cache loaders never write to the database (crawlers request them). Writes belong to ingest or logged-in POST routes.",
  },
  {
    selector:
      "CallExpression[callee.property.name=/^\\$executeRaw/], TaggedTemplateExpression[tag.property.name=/^\\$executeRaw/]",
    message:
      "Public pages and public cache loaders never write to the database (crawlers request them).",
  },
];

const WRITE_ONLY_MODULES = [
  "@/lib/ingest/services/persist-service",
  "@/lib/movie/persistence",
  "@/lib/movie/resolve",
  "@/lib/movie/merge-service",
  "@/lib/movie/canonical-merge",
  "@/lib/people/resolve",
  "@/lib/marketplace/mutations",
  "@/lib/user-movies/import",
].map((name) => ({
  name,
  message:
    "Public pages and public cache loaders never write to the database; this module writes.",
}));

const WRITE_FUNCTIONS = [
  {
    name: "@/lib/movie/relations",
    importNames: ["syncMovieDirectors", "syncMovieDirectorsFromTmdbId", "syncMovieTags"],
  },
  {
    name: "@/lib/user-movies/service",
    importNames: ["addWant", "removeWant", "markWatched", "removeWatched"],
  },
  {
    name: "@/lib/user-people/service",
    importNames: ["addPersonWant", "removePersonWant"],
  },
].map((entry) => ({
  ...entry,
  message:
    "Public pages and public cache loaders never write to the database; this function writes.",
}));

const PUBLIC_READ_ONLY_FILES = [
  "app/layout.tsx",
  "app/(browse)/layout.tsx",
  "app/(browse)/page.tsx",
  "app/(browse)/date/**",
  "app/(browse)/films/**",
  "app/(browse)/people/**",
  "app/(browse)/map/**",
  "app/(browse)/market/page.tsx",
  "app/(browse)/market/films/**",
  "lib/cache/**",
];

// Unregistered MoMA experiment (see lib/ingest/theaters.ts): not part of ingest.
const MOMA_EXPERIMENT_FILES = [
  "lib/ingest/adapters/moma-adapter.ts",
  "lib/ingest/adapters/moma-browser.ts",
  "lib/ingest/core/browser-session.ts",
];

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    plugins: { import: importPlugin },
    rules: {
      "import/no-cycle": ["warn", { maxDepth: "∞" }],
      "import/no-unresolved": "error",
      "no-restricted-syntax": ["error", NO_HARDCODED_TIMEZONE],
    },
    settings: {
      "import/resolver": {
        node: {
          extensions: [".ts", ".tsx", ".js", ".jsx"],
        },
      },
    },
  },
  {
    files: ["lib/timezone.ts"],
    rules: { "no-restricted-syntax": "off" },
  },
  {
    files: ["lib/ingest/adapters/**/*.ts"],
    rules: {
      "no-restricted-syntax": ["error", NO_HARDCODED_TIMEZONE, ADAPTER_MUST_RETHROW],
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: ["@/lib/movie/persistence", "**/movie/persistence", "@/lib/prisma", "**/prisma", "@prisma/client", "@/lib/ingest/services/*", "../services/*"],
              message:
                "Adapters return ScrapedShowtime[] and never touch the database; persistence is lib/ingest/pipeline.ts.",
            },
          ],
        },
      ],
    },
  },
  {
    files: PUBLIC_READ_ONLY_FILES,
    rules: {
      "no-restricted-syntax": ["error", NO_HARDCODED_TIMEZONE, ...PUBLIC_READ_ONLY],
      "no-restricted-imports": [
        "error",
        { paths: [...WRITE_ONLY_MODULES, ...WRITE_FUNCTIONS] },
      ],
    },
  },
  {
    files: MOMA_EXPERIMENT_FILES,
    rules: { "no-restricted-syntax": "off", "no-restricted-imports": "off" },
  },
  globalIgnores([
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    "node_modules/**",
  ]),
]);

export default eslintConfig;
