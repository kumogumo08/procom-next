import { spawn } from 'node:child_process';
import { resolve } from 'node:path';
import { developmentEnv } from './env.mjs';

try {
  const env = developmentEnv();
  const child = spawn(process.execPath, [resolve('node_modules/next/dist/bin/next'), 'dev', '-H', 'localhost', '-p', '3000'], {
    env, stdio: 'inherit',
  });
  child.on('error', (error) => { console.error(error.message); process.exitCode = 1; });
  child.on('exit', (code) => { process.exitCode = code ?? 1; });
} catch (error) {
  console.error(`[Procom development] ${error.message}`);
  process.exitCode = 1;
}
