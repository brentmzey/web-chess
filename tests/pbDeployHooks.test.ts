import { describe, expect, it } from 'bun:test';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  buildDeployHooksArgs,
  parseDeployHooksFlags,
  runDeployHooks,
  type ExecFileSyncFn
} from '../scripts/pb-deploy-hooks';

describe('parseDeployHooksFlags', () => {
  it('defaults both flags to false when neither is present', () => {
    expect(parseDeployHooksFlags([])).toEqual({ dryRun: false, force: false });
    expect(parseDeployHooksFlags(['--verbose', '-e', 'pb_data'])).toEqual({ dryRun: false, force: false });
  });

  it('recognizes --dry-run and --force independently and together, ignoring unrelated flags', () => {
    expect(parseDeployHooksFlags(['--dry-run'])).toEqual({ dryRun: true, force: false });
    expect(parseDeployHooksFlags(['--force'])).toEqual({ dryRun: false, force: true });
    expect(parseDeployHooksFlags(['--dry-run', '--force'])).toEqual({ dryRun: true, force: true });
    expect(parseDeployHooksFlags(['--verbose', '--dry-run', '--out', '/tmp/x'])).toEqual({ dryRun: true, force: false });
  });
});

describe('buildDeployHooksArgs', () => {
  const BASE_ARGS = ['deploy', 'web-chess', '--include', 'pb_hooks/**/*', '--no-node-modules'];

  it('always includes the base deploy command with --no-node-modules, regardless of flags', () => {
    expect(buildDeployHooksArgs({ dryRun: false, force: false })).toEqual(BASE_ARGS);
  });

  it('appends --dry-run only when requested', () => {
    expect(buildDeployHooksArgs({ dryRun: true, force: false })).toEqual([...BASE_ARGS, '--dry-run']);
  });

  it('appends --force only when requested', () => {
    expect(buildDeployHooksArgs({ dryRun: false, force: true })).toEqual([...BASE_ARGS, '--force']);
  });

  it('appends both, --dry-run before --force, when both are requested', () => {
    expect(buildDeployHooksArgs({ dryRun: true, force: true })).toEqual([...BASE_ARGS, '--dry-run', '--force']);
  });
});

describe('runDeployHooks', () => {
  /** An empty-string token is deliberately distinct from an OMITTED one — `options.token` uses `??`
   * (nullish coalescing), so passing `''` explicitly simulates "no token" deterministically,
   * independent of whatever POCKETHOST_TOKEN may or may not be set to in the real shell running
   * this test suite (never relies on, or mutates, the real environment). */
  it('throws a plain Error (never calls process.exit itself) when no token is available', () => {
    let execCalls = 0;
    const fakeExec: ExecFileSyncFn = () => {
      execCalls += 1;
      return '';
    };
    expect(() => runDeployHooks({ argv: [], token: '', execFn: fakeExec })).toThrow('POCKETHOST_TOKEN is not set');
    expect(execCalls).toBe(0);
  });

  it('never shells out — calls execFn with the literal "pockethost" command and a plain argv array, never a shell string', () => {
    const calls: Array<{ command: string; args: readonly string[]; options: Record<string, unknown> }> = [];
    const fakeExec: ExecFileSyncFn = (command, args, options) => {
      calls.push({ command, args, options });
      return '';
    };

    runDeployHooks({ argv: [], token: 'ph_pat_fake', execFn: fakeExec });

    expect(calls).toHaveLength(1);
    expect(calls[0]!.command).toBe('pockethost');
    expect(calls[0]!.args).toEqual(['deploy', 'web-chess', '--include', 'pb_hooks/**/*', '--no-node-modules']);
    expect(calls[0]!.options).toEqual({ stdio: 'inherit' });
  });

  it('forwards --dry-run from argv through to the real pockethost command, deploying nothing', () => {
    const calls: Array<{ args: readonly string[] }> = [];
    const fakeExec: ExecFileSyncFn = (_command, args) => {
      calls.push({ args });
      return '';
    };

    const result = runDeployHooks({ argv: ['--dry-run'], token: 'ph_pat_fake', execFn: fakeExec });

    expect(calls[0]!.args).toContain('--dry-run');
    expect(result).toEqual({
      args: ['deploy', 'web-chess', '--include', 'pb_hooks/**/*', '--no-node-modules', '--dry-run'],
      dryRun: true,
      force: false
    });
  });

  it('forwards --force from argv independently of --dry-run', () => {
    const calls: Array<{ args: readonly string[] }> = [];
    const fakeExec: ExecFileSyncFn = (_command, args) => {
      calls.push({ args });
      return '';
    };

    const result = runDeployHooks({ argv: ['--force'], token: 'ph_pat_fake', execFn: fakeExec });

    expect(calls[0]!.args).toContain('--force');
    expect(calls[0]!.args).not.toContain('--dry-run');
    expect(result.dryRun).toBe(false);
    expect(result.force).toBe(true);
  });

  it('forwards both flags together, exactly matching what a real "bun run pb:deploy-hooks -- --dry-run --force" invocation would send', () => {
    const calls: Array<{ args: readonly string[] }> = [];
    const fakeExec: ExecFileSyncFn = (_command, args) => {
      calls.push({ args });
      return '';
    };

    const result = runDeployHooks({ argv: ['--dry-run', '--force'], token: 'ph_pat_fake', execFn: fakeExec });

    expect(calls[0]!.args).toEqual([
      'deploy',
      'web-chess',
      '--include',
      'pb_hooks/**/*',
      '--no-node-modules',
      '--dry-run',
      '--force'
    ]);
    expect(result.dryRun).toBe(true);
    expect(result.force).toBe(true);
  });

  it('propagates a real deploy failure (e.g. the CLI pausing because remote files changed) as a thrown error, never swallowing it', () => {
    const fakeExec: ExecFileSyncFn = () => {
      throw new Error('files changed on the remote since your last deploy');
    };
    expect(() => runDeployHooks({ argv: [], token: 'ph_pat_fake', execFn: fakeExec })).toThrow(
      'files changed on the remote'
    );
  });
});

describe('package.json "pb:deploy-hooks" script forwards extra argv to the script (so --dry-run/--force actually reach it)', () => {
  it('matches the "$@" forwarding idiom needed for "bun run pb:deploy-hooks -- --dry-run" to actually reach process.argv', () => {
    const pkg = JSON.parse(readFileSync(resolve(process.cwd(), 'package.json'), 'utf-8')) as {
      readonly scripts: Readonly<Record<string, string>>;
    };
    expect(pkg.scripts['pb:deploy-hooks']).toBe(
      "zsh -c 'source ~/.zshrc 2>/dev/null; bun run scripts/pb-deploy-hooks.ts \"$@\"' --"
    );
  });
});
