import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const webServerPath = resolve(repoRoot, 'apps', 'web', 'server.mjs');
const cloudDevPath = resolve(repoRoot, '..', 'ds-linter-cloud', 'scripts', 'dev.mjs');
const cloudRoot = resolve(repoRoot, '..', 'ds-linter-cloud');

// When sibling ds-linter-cloud exists, delegate to its unified launcher (Homepage + Dashboard)
if (existsSync(cloudDevPath)) {
  const child = spawn(process.execPath, [cloudDevPath], {
    cwd: cloudRoot,
    env: process.env,
    stdio: 'inherit',
  });

  const forwardSignal = (signal) => {
    if (!child.killed) {
      child.kill(signal);
    }
  };
  process.on('SIGINT', () => forwardSignal('SIGINT'));
  process.on('SIGTERM', () => forwardSignal('SIGTERM'));
  child.on('exit', (code) => process.exit(code ?? 0));
} else {
  // Standalone fallback: start only the light homepage server and open it
  const webPort = Number(process.env.PORT ?? 4173);
  const host = process.env.HOST ?? '127.0.0.1';
  const displayHost = host === '127.0.0.1' ? 'localhost' : host;
  const homepageUrl = `http://${displayHost}:${webPort}`;

  const child = spawn(process.execPath, [webServerPath], {
    cwd: dirname(webServerPath),
    env: { ...process.env, HOST: host, PORT: String(webPort) },
    stdio: 'inherit',
  });

  if (process.stdout.isTTY && !process.env.CI && process.env.DS_LINTER_NO_OPEN !== '1') {
    setTimeout(() => {
      try {
        if (process.platform === 'win32') {
          spawn('cmd.exe', ['/d', '/s', '/c', 'start', '', homepageUrl], {
            detached: true,
            stdio: 'ignore',
          }).unref();
        } else if (process.platform === 'darwin') {
          spawn('open', [homepageUrl], { detached: true, stdio: 'ignore' }).unref();
        } else {
          spawn('xdg-open', [homepageUrl], { detached: true, stdio: 'ignore' }).unref();
        }
      } catch {
        // Best-effort browser open
      }
    }, 300).unref();
  }

  process.on('SIGINT', () => child.kill('SIGTERM'));
  process.on('SIGTERM', () => child.kill('SIGTERM'));
  child.on('exit', (code) => process.exit(code ?? 0));
}
