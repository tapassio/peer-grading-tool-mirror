import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));

/** Path of the local DocPouch compose file. */
export const defaultComposeFile = join(here, 'docker-compose.yml');

/**
 * Ensure `OIDC_AUTO_CONSENT_CLIENTS=<clientId>` is present in the local
 * docker-compose.yml, so DocPouch skips its consent screen for the PGT client.
 *
 * The value is checkout-specific: the client id is created by dynamic
 * registration, so it is written at runtime instead of being committed.
 *
 * Idempotent. Returns true when the file changed (and DocPouch was restarted),
 * false when it already matched.
 *
 * @param {string | null | undefined} clientId
 * @param {{ composeFile?: string, restart?: boolean, log?: (message: string) => void }} [options]
 */
export function ensureAutoConsent(
  clientId,
  { composeFile = defaultComposeFile, restart = true, log = console.log } = {},
) {
  if (!clientId) return false;

  const desired = `      - OIDC_AUTO_CONSENT_CLIENTS=${clientId}`;
  const current = readFileSync(composeFile, 'utf8');
  const re = /^[ \t]*-[ \t]*OIDC_AUTO_CONSENT_CLIENTS=.*$/m;
  const next = re.test(current)
    ? current.replace(re, desired)
    : current.replace(/^([ \t]*-[ \t]*OIDC_ISSUER=.*)$/m, `$1\n${desired}`);

  if (next === current) {
    log(`OIDC_AUTO_CONSENT_CLIENTS already enabled for ${clientId}`);
    return false;
  }

  writeFileSync(composeFile, next);
  log(
    'docker-compose.yml: OIDC_AUTO_CONSENT_CLIENTS updated' +
      (restart ? ', restarting DocPouch' : ''),
  );

  if (restart) {
    const up = spawnSync('docker', ['compose', '-f', composeFile, 'up', '-d'], {
      stdio: 'inherit',
    });
    if (up.status !== 0) {
      throw new Error(`docker compose up failed (exit ${up.status})`);
    }
  }

  return true;
}
