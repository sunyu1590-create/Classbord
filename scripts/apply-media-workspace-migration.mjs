import { readFile } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const config=JSON.parse(await readFile(path.join(root,'cloudbaserc.json'),'utf8'));
const sql=await readFile(path.join(root,'cloudbase/migrations/20261130004100_media_workspace.sql'),'utf8');
const run=promisify(execFile),cli=process.env.TCB_BIN||'/home/agent/.local/bin/tcb';
try{
  await run(cli,['db','execute','-e',config.envId,'--role','cloudbase_postgres','--sql',sql,'--json'],{maxBuffer:4*1024*1024});
  process.stdout.write('CloudBase media workspace migration applied.\n');
}catch(cause){
  throw new Error(`CloudBase media workspace migration failed (${cause.code||'CLI error'}).`);
}
