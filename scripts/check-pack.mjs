// Packs the library the way `npm publish` would, then fails if the package holds anything
// unexpected or gitleaks finds a secret in it. Git hooks only scan git; this covers npm.
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const ALLOWED = [/^package\.json$/, /^README\.md$/, /^LICENSE$/, /^dist\//];

const dir = mkdtempSync(join(tmpdir(), "wsf-ferries-pack-"));
try {
  const out = execFileSync("npm", ["pack", "--json", "--pack-destination", dir], {
    encoding: "utf8",
  });
  const [result] = JSON.parse(out);
  const unexpected = result.files
    .map((f) => f.path)
    .filter((p) => !ALLOWED.some((re) => re.test(p)));
  if (unexpected.length > 0) {
    console.error(`Unexpected files in the package:\n  ${unexpected.join("\n  ")}`);
    process.exit(1);
  }

  const contents = join(dir, "contents");
  execFileSync("mkdir", [contents]);
  execFileSync("tar", ["-xzf", join(dir, result.filename), "-C", contents]);
  execFileSync(
    "gitleaks",
    ["dir", contents, "--redact", "--no-banner", "--config", ".gitleaks.toml", "--exit-code", "1"],
    { stdio: "inherit" },
  );
  console.log(`Package OK: ${result.files.length} files, no secrets found.`);
} finally {
  rmSync(dir, { recursive: true, force: true });
}
