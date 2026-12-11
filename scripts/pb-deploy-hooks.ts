import { execFileSync } from 'node:child_process';
import { logger } from '../src/utils/logger';

export interface DeployHooksFlags {
  readonly dryRun: boolean;
  readonly force: boolean;
}

/**
 * Parses this script's own CLI flags out of argv. Only `--dry-run` and `--force` are recognized —
 * the two flags `pockethost deploy` itself actually exposes (confirmed via `pockethost deploy
 * --help`): `--dry-run` "list[s] what would be deployed, deploy[s] nothing", and `--force`
 * "deploy[s] even when files changed on the remote since your last deploy, pull or dev,
 * overwriting them". Anything else in argv is simply ignored rather than rejected, so an unrelated
 * future flag never breaks this parser.
 */
export const parseDeployHooksFlags = (argv: readonly string[]): DeployHooksFlags => ({
  dryRun: argv.includes('--dry-run'),
  force: argv.includes('--force')
});

/**
 * Builds the exact `pockethost deploy` argv this script always uses, plus whichever of
 * `--dry-run`/`--force` the caller asked for. Returned as a plain string array — passed to
 * `execFileSync` with no shell involved at all, so there is zero shell-quoting/injection surface.
 *
 * `--no-node-modules` is essential and always included unconditionally: this repo's `package.json`
 * has real `dependencies` (chess.js, dayjs, gsap, three, tslog, zod) for the frontend 3D bundle,
 * none of which the Goja JSVM hooks in `pb_hooks/` ever import — without this flag the CLI ships
 * this repo's entire production `node_modules` tree to the PocketBase instance by default.
 */
export const buildDeployHooksArgs = (flags: DeployHooksFlags): readonly string[] => {
  const args = ['deploy', 'web-chess', '--include', 'pb_hooks/**/*', '--no-node-modules'];
  if (flags.dryRun) args.push('--dry-run');
  if (flags.force) args.push('--force');
  return args;
};

export interface DeployHooksResult {
  readonly args: readonly string[];
  readonly dryRun: boolean;
  readonly force: boolean;
}

/** Narrow structural type for the one `execFileSync` call shape this script actually uses — a fake
 * injected in tests only needs to satisfy this shape, not Node's full `child_process` typing. */
export type ExecFileSyncFn = (command: string, args: readonly string[], options: Record<string, unknown>) => unknown;

/**
 * Deploys (or, with `--dry-run`, lists what WOULD be deployed with zero actual changes) `pb_hooks/`
 * to the `web-chess` PocketHost instance via the native `pockethost` CLI
 * (https://pockethost.io/blog/sftp-sunset — PocketHost retires SFTP 2027-02-06, so this project
 * only ever uses the CLI path; the CLI itself is linked once via `pockethost link` and that link
 * lives in the committed `.pocketbase/remotes.json`, not this script).
 *
 * The old npm `pockethost@4.x` package (invoked here via `bunx --package pockethost`) was retired
 * on 2026-11-21 — PocketHost's own announcement says those endpoints now return errors like "File
 * not found" or "Token rejected". The fix is the native binary (`brew install pockethost/tap/pockethost`
 * or the install script at pockethost.io/install.sh), called directly here with no npm/bunx wrapper
 * and no shell string — `execFileSync('pockethost', args, ...)` passes a plain argv array, so there
 * is no shell-quoting/injection surface at all.
 *
 * Authenticated via `POCKETHOST_TOKEN`, a personal access token from the PocketHost dashboard,
 * sourced only from your shell profile (`~/.zshrc`) — never hardcoded, never printed.
 *
 * Every dependency (`argv`, `token`, `execFn`) is injected with a real production default, so the
 * flag-parsing, command-construction, and missing-token-handling logic can all be unit tested
 * end-to-end without ever shelling out to the real `pockethost` binary or touching the live
 * instance. Throws a plain `Error` on a missing token rather than calling `process.exit` itself —
 * that belongs only in the `import.meta.main` block below, so this function is safe to call
 * directly from a test without killing the test process.
 */
export function runDeployHooks(
  options: {
    readonly argv?: readonly string[];
    readonly token?: string | undefined;
    readonly execFn?: ExecFileSyncFn;
  } = {}
): DeployHooksResult {
  const argv = options.argv ?? process.argv.slice(2);
  const token = options.token ?? process.env.POCKETHOST_TOKEN;
  const execFn: ExecFileSyncFn = options.execFn ?? (execFileSync as unknown as ExecFileSyncFn);

  if (!token) {
    throw new Error('POCKETHOST_TOKEN is not set');
  }

  const flags = parseDeployHooksFlags(argv);
  const args = buildDeployHooksArgs(flags);

  logger.info('[pb:deploy-hooks] deploying pb_hooks/ to web-chess via pockethost CLI', {
    dryRun: flags.dryRun,
    force: flags.force
  });
  execFn('pockethost', args, { stdio: 'inherit' });
  logger.info(
    flags.dryRun
      ? '[pb:deploy-hooks] dry run complete — nothing was deployed'
      : '[pb:deploy-hooks] hook deployment successful'
  );

  return { args, dryRun: flags.dryRun, force: flags.force };
}

if (import.meta.main) {
  try {
    runDeployHooks();
  } catch (err) {
    if (err instanceof Error && err.message === 'POCKETHOST_TOKEN is not set') {
      logger.error('[pb:deploy-hooks] POCKETHOST_TOKEN is not set');
      console.error('Get a personal access token from the PocketHost dashboard, then add:');
      console.error('  export POCKETHOST_TOKEN="ph_pat_..."');
      console.error('to ~/.zshrc, then re-run: bun run pb:deploy-hooks');
    } else {
      logger.error('[pb:deploy-hooks] hook deployment failed', {
        error: err instanceof Error ? err.message : String(err)
      });
    }
    process.exit(1);
  }
}
