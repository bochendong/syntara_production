import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';

// A private Unix socket in a fresh directory. No TCP listener or inherited database URL.
export function temporaryWorkspacePostgres(t, disconnect) {
  const dir = mkdtempSync('/tmp/syn-workspace-');
  const cluster = dir + '/db';
  const run = (command, args) => execFileSync(command, args, { encoding: 'utf8', stdio: 'pipe' });
  let started = false;
  t.after(async () => {
    try {
      await disconnect();
    } finally {
      if (started) run('pg_ctl', ['-D', cluster, '-m', 'fast', '-w', 'stop']);
      rmSync(dir, { recursive: true, force: true });
    }
  });
  run('initdb', ['-D', cluster, '-U', 'postgres', '-A', 'trust', '--no-locale', '-E', 'UTF8']);
  run('pg_ctl', ['-D', cluster, '-l', dir + '/server.log', '-o', `-k ${dir} -h ''`, '-w', 'start']);
  started = true;
  const sql = (...args) =>
    run('psql', [
      '-X',
      '-h',
      dir,
      '-U',
      'postgres',
      '-d',
      'postgres',
      '-v',
      'ON_ERROR_STOP=1',
      ...args,
    ]);

  return {
    sql,
    datasourceUrl: 'postgresql://postgres@localhost:5432/postgres?host=' + encodeURIComponent(dir),
  };
}
