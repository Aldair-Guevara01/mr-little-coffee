const { spawnSync } = require('node:child_process');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const env = {
  ...process.env, NODE_ENV: 'production', NEXT_TELEMETRY_DISABLED: '1',
  NEXT_PUBLIC_API_URL: '/api', NEXT_LOCAL_BUILD: '', NEXT_VERIFY: '',
  NEXT_PUBLIC_DEMO_MODE: process.env.NEXT_PUBLIC_DEMO_MODE || '1',
};
for (const [directory, executable, args] of [
  ['backend', 'typescript/bin/tsc', ['-p', 'tsconfig.build.json']],
  ['erp', 'typescript/bin/tsc', ['--noEmit']],
  ['frontend', 'next/dist/bin/next', ['build', '--webpack']],
]) {
  const cwd = path.join(root, directory);
  const entry = require.resolve(executable, { paths: [cwd] });
  const result = spawnSync(process.execPath, [entry, ...args], { cwd, env, stdio: 'inherit', windowsHide: true });
  if (result.error || result.status !== 0) process.exit(result.status || 1);
}
