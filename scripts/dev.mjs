import { spawn } from 'node:child_process';
import { createServer } from 'vite';
import electronPath from 'electron';

async function start() {
  await new Promise((resolve, reject) => {
    const tsc = spawn(
      process.execPath,
      ['node_modules/typescript/bin/tsc', '-p', 'tsconfig.electron.json'],
      { stdio: 'inherit', shell: false }
    );
    tsc.on('exit', (code) => {
      if (code === 0) resolve();
      else reject(new Error(`TypeScript electron build failed with code ${code}`));
    });
  });

  const server = await createServer();
  await server.listen();
  const address = server.httpServer.address();
  const port = typeof address === 'object' && address ? address.port : 5173;
  const devUrl = `http://localhost:${port}`;

  console.log(`[Interview Companion] Renderer dev server: ${devUrl}`);

  const { ELECTRON_RUN_AS_NODE, ...childEnv } = process.env;
  const child = spawn(String(electronPath), ['.'], {
    stdio: 'inherit',
    env: {
      ...childEnv,
      VITE_DEV_SERVER_URL: devUrl,
    },
  });

  const cleanup = async () => {
    if (!child.killed) child.kill();
    await server.close();
    process.exit(0);
  };

  child.on('exit', async () => {
    await server.close();
    process.exit(0);
  });

  process.on('SIGINT', cleanup);
  process.on('SIGTERM', cleanup);
}

start().catch((err) => {
  console.error('[Interview Companion] Failed to start dev environment:', err);
  process.exit(1);
});
