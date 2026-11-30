import { spawn } from 'node:child_process';
import { access, mkdir, open } from 'node:fs/promises';
import { setTimeout } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

const project = fileURLToPath(new URL('../', import.meta.url));
const address = 'http://127.0.0.1:4178/';

async function isWinterlightReady() {
  try {
    const response = await fetch(address, { redirect: 'manual', signal: AbortSignal.timeout(900) });
    if (!response.ok) return false;
    const html = await response.text();
    return html.includes('Winterlight') && html.includes('id="gesture-toggle"');
  } catch {
    return false;
  }
}

async function ensurePreview() {
  if (await isWinterlightReady()) {
    console.log('Winterlight 预览正在运行。');
    return;
  }

  const vite = join(project, 'node_modules', 'vite', 'bin', 'vite.js');
  await Promise.all([
    access(vite),
    access(join(project, 'dist', 'index.html')),
  ]).catch(() => {
    throw new Error('缺少 Vite 或构建文件。可在项目目录运行 npm ci 与 npm run build 后再启动。');
  });

  const logDirectory = join(project, 'node_modules', '.cache', 'winterlight-session');
  await mkdir(logDirectory, { recursive: true });
  const logPath = join(logDirectory, 'preview.log');
  const log = await open(logPath, 'a');
  let server;
  let startupError;
  try {
    server = spawn(process.execPath, [vite, 'preview', '--host', '127.0.0.1', '--port', '4178', '--strictPort'], {
      cwd: project,
      detached: true,
      windowsHide: true,
      stdio: ['ignore', log.fd, log.fd],
    });
    server.on('error', error => { startupError = error; });
    server.unref();
  } finally {
    await log.close();
  }

  const deadline = Date.now() + 8_000;
  while (Date.now() < deadline) {
    if (await isWinterlightReady()) {
      console.log('Winterlight 预览已启动。');
      return;
    }
    if (startupError || server.exitCode !== null) break;
    await setTimeout(240);
  }

  if (server.exitCode === null && !startupError) server.kill();
  throw new Error('无法启动本地预览。可查看日志 ' + logPath, { cause: startupError });
}

try {
  await ensurePreview();
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
