# Security Policy

## Reporting a vulnerability

Please report security issues privately through
[GitHub private vulnerability reporting](https://github.com/SeanVasey/VIZION/security/advisories/new)
("Report a vulnerability" on the repository's **Security** tab). Do not open a
public issue for undisclosed vulnerabilities. We aim to acknowledge within 72
hours and to ship a fix or mitigation promptly.

## Security posture (non-negotiable guardrails)

- **No DIY auth.** Authentication is handled exclusively by Supabase Auth (magic link,
  GitHub, and Google). JWTs are short-lived (≤ 7 days) with rotation.
- **Row-Level Security on every table from creation.** Policies restrict every
  `select/insert/update/delete` to `auth.uid() = user_id`; child tables join through
  parent ownership. No table ships without a policy.
- **Model provider keys are server-side only.** All twelve provider keys —
  `ANTHROPIC_API_KEY`, `OPENAI_API_KEY`, `GOOGLE_API_KEY`, `DEEPSEEK_API_KEY`,
  `META_API_KEY`, `MINIMAX_API_KEY`, `MISTRAL_API_KEY`, `MOONSHOT_API_KEY`,
  `PERPLEXITY_API_KEY`, `DASHSCOPE_API_KEY`, `XAI_API_KEY`, `ZAI_API_KEY` (the
  full set in `src/lib/providers/config.ts` `PROVIDER_KEY_ENV`) — are read only
  inside Next route handlers (the provider-adapter proxy) and never reach the
  client bundle.
- **The service-role key has exactly one consumer** — the account-deletion route
  handler (`/auth/delete-account` via `src/lib/supabase/admin.ts`, `server-only`).
  It is constructed per request after the session is verified, the only identifier
  it ever receives is the session's own user id, and when
  `SUPABASE_SERVICE_ROLE_KEY` is unset the flow fails closed with a clear error.
- **One exact route bypasses session authentication:** `/api/cron/keep-alive`.
  It validates the server-only cron bearer before accessing the database,
  rejects missing or invalid secret configuration, uses only the anon key,
  and reports failures without logging database error details or credentials.
  Other cron paths retain session authentication. The scheduled reads mitigate
  inactivity; they do not guarantee that Supabase will remain active.
- **Per-user rate limits and cost caps** on every model route.
- **Parameterized queries** everywhere; no string-built SQL.
- **`npm audit`** runs in CI on every PR and push to `main`.
- **Security headers** (HSTS, `X-Content-Type-Options`, `Referrer-Policy`,
  `X-Frame-Options`, `Permissions-Policy`) are set in `next.config.ts`; documents
  receive a per-request **nonce-based CSP** from the middleware (`script-src` has
  no `'unsafe-inline'`; `style-src` retains it — see
  `src/lib/security/csp.ts`).
- **Console stripping** in production builds (keeping `error`/`warn`).
- **Server is the source of truth.** Local storage is convenience only — never the
  only copy of user data, mitigating iOS ITP cache eviction.

## Secrets

No secrets are ever committed. `.env.example` documents the required variable shape;
real values live in `.env*.local` (gitignored) and in the Vercel project environment.

## Supported versions

VIZION is pre-1.0; security fixes target the latest `main`.
