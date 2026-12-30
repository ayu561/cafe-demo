import { spawn } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

const folder = fileURLToPath(new URL('.', import.meta.url));
const url = 'http://127.0.0.1:' + (process.env.PORT || 3000);

async function ready() {
  try {
    const response = await fetch(url + '/api/cafe', { signal: AbortSignal.timeout(1000) });
    const data = await response.json();
    return response.ok && data.config?.name && Array.isArray(data.menu);
  } catch {
    return false;
  }
}

if (!(await ready())) {
  const server = spawn(process.execPath, ['server.mjs'], {
    cwd: folder,
    detached: true,
    windowsHide: true,
    stdio: 'ignore'
  });
  server.unref();
  for (let i = 0; i < 30; i++) {
    await delay(250);
    if (await ready() || server.exitCode !== null) break;
  }
}

if (!(await ready())) {
  console.error('Could not start the cafe at ' + url + '. Run node server.mjs in this folder for details.');
  process.exitCode = 1;
} else {
  console.log('Cafe ready at ' + url);
  if (!process.argv.includes('--check')) {
    spawn('rundll32.exe', ['url.dll,FileProtocolHandler', url], { windowsHide: true });
  }
}
