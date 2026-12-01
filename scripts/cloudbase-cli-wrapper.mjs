import { access, readFile, realpath } from 'node:fs/promises';
import path, { delimiter } from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const args = process.argv.slice(2);
const envParamsIndex = args.indexOf('--env-params');
if (envParamsIndex >= 0 && args[envParamsIndex + 1]?.startsWith('@')) {
  args[envParamsIndex + 1] = await readFile(args[envParamsIndex + 1].slice(1), 'utf8');
}

const executable = process.env.TCB_BIN || 'tcb';
let tcbPath;
if (executable.includes(path.sep)) {
  tcbPath = await realpath(executable);
} else {
  for (const directory of (process.env.PATH || '').split(delimiter)) {
    const candidate = path.join(directory, executable);
    try {
      await access(candidate);
      tcbPath = await realpath(candidate);
      break;
    } catch {}
  }
}
if (!tcbPath) throw new Error('CloudBase CLI (tcb) was not found in PATH.');

process.argv = [process.execPath, tcbPath, ...args];
createRequire(fileURLToPath(import.meta.url))(tcbPath);
