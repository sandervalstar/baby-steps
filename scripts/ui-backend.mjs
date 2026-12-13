import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';

await mkdir('.local', { recursive: true });
const directory = await mkdtemp('.local/ui-db-');
try {
  await new Promise((resolve, reject) => {
    const setup = spawn('.local/pocketbase', ['superuser', 'create', 'ui-initialization@example.test', randomUUID(),
      `--dir=${directory}`, '--migrationsDir=backend/pb_migrations', '--hooksDir=backend/pb_hooks'], { stdio: 'ignore' });
    setup.once('error', reject);
    setup.once('exit', code => code === 0 ? resolve() : reject(new Error(`UI test database initialization failed (${code}).`)));
  });
} catch (error) {
  await rm(directory, { recursive: true });
  throw error;
}
const child = spawn('.local/pocketbase', ['serve', '--http=127.0.0.1:8092', `--dir=${directory}`, '--migrationsDir=backend/pb_migrations', '--hooksDir=backend/pb_hooks'], { stdio: 'inherit' });
const finished = new Promise(resolve => {
  child.once('exit', code => { if (code) process.exitCode = code; resolve(); });
  child.once('error', error => { console.error('Cannot start UI test PocketBase:', error); process.exitCode = 1; resolve(); });
});
for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => child.kill(signal));
await finished;
await rm(directory, { recursive: true });
