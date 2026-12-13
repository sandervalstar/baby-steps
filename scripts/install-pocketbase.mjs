import { mkdir, writeFile, chmod, unlink } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { platform, arch } from 'node:os';

const platforms = { darwin: 'darwin', linux: 'linux', win32: 'windows' };
const architectures = { arm64: 'arm64', x64: 'amd64' };
const os = platforms[platform()];
const cpu = architectures[arch()];
if (!os || !cpu) throw new Error('Unsupported PocketBase platform.');
const version = '0.40.6';
const url = `https://github.com/pocketbase/pocketbase/releases/download/v${version}/pocketbase_${version}_${os}_${cpu}.zip`;
await mkdir('.local', { recursive: true });
const response = await fetch(url);
if (!response.ok) throw new Error(`PocketBase download failed: ${response.status}`);
await writeFile('.local/pocketbase.zip', new Uint8Array(await response.arrayBuffer()));
if (platform() === 'win32') {
  execFileSync('powershell', ['-NoProfile', '-Command', 'Expand-Archive -Force .local/pocketbase.zip .local']);
} else {
  execFileSync('unzip', ['-o', '.local/pocketbase.zip', 'pocketbase', '-d', '.local'], { stdio: 'inherit' });
  await chmod('.local/pocketbase', 0o755);
}
await unlink('.local/pocketbase.zip');
console.log(`Installed PocketBase ${version} in .local`);
