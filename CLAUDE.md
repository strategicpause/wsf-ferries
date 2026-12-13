# wsf-ferries

A TypeScript client and cache for Washington State Ferries data from the WSDOT APIs. **Public repository, MIT licensed.** Anything committed here is visible to the world. Design: `docs/design.md`.

**Current state:** library built and tested (`pnpm verify` runs every check; see README). Not yet committed or published to npm.

## Hard rules

1. **Never write, commit, push or send a secret anywhere.** That includes the WSDOT access code, API keys, tokens and passwords.
   - The only place for a real value is a local `.env` file (gitignored), used only by optional live tests. Nick creates that file himself.
   - That rules out code, tests, fixtures, docs, examples, comments, commit messages, pull requests, issues, URLs, logs, error messages and screenshots.
   - In docs and examples, use placeholders such as `YOUR_CODE`.
   - Never ask Nick to paste a secret into the chat. If one appears in the chat, a file or a command's output, don't repeat it. Tell him to rotate it.
   - Add new secret names to `.env.example`, with an empty value.
   - Secret scanning (gitleaks with `.gitleaks.toml`) runs on every commit and push (lefthook, set up with `lefthook install`), in CI (`.github/workflows/secret-scan.yml`), and through GitHub's own secret scanning. Never bypass it (`--no-verify`) or weaken its rules. A false positive gets a narrow, commented allowlist entry, reviewed by Nick.
2. **Tests never call WSDOT.** Use canned responses through the `HttpClient` interface. Recorded responses must have access codes removed before they're saved.
3. **The library imports only zod.** No platform SDKs. Storage, HTTP and time go through interfaces (`docs/design.md`). Lint and `scripts/check-deps.mjs` enforce this.
4. **Write only what you have checked is true** in docs, comments and commit messages. Mark planned things as planned and unverified things as "to verify".

## Git and pull requests

Never create, update, close or merge a pull request, or commit or push, unless Nick asks in the conversation. Leave changes in the working tree for him to review.
