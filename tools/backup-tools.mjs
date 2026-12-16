// Locates gpg and tar on Windows/macOS/Linux and runs a preflight before any backup work starts.
// Windows: gpg ships with Git for Windows (Git\usr\bin\gpg.exe) and is often NOT on PowerShell's PATH;
// tar must be the Windows bsdtar (System32\tar.exe) because GNU tar treats "C:\..." as a remote host.
import { existsSync, readFileSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { execFileSync } from 'node:child_process';

const WIN = process.platform === 'win32';
const which = (n) => { try { return execFileSync(WIN ? 'where.exe' : 'which', [n], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).split(/\r?\n/).filter(Boolean); } catch { return []; } };

function findGpg() {
  const c = [process.env.GPG_PATH, ...which('gpg')];
  if (WIN) {
    for (const g of which('git')) c.push(join(dirname(dirname(g)), 'usr', 'bin', 'gpg.exe'));   // ...\Git\cmd\git.exe -> ...\Git\usr\bin
    const pf = [process.env.ProgramFiles, process.env['ProgramFiles(x86)'], process.env.LOCALAPPDATA && join(process.env.LOCALAPPDATA, 'Programs')];
    for (const p of pf.filter(Boolean)) c.push(join(p, 'Git', 'usr', 'bin', 'gpg.exe'), join(p, 'GnuPG', 'bin', 'gpg.exe'));
  }
  return c.find((p) => p && existsSync(p)) || (!WIN && which('gpg')[0]);
}
function findTar() {
  if (WIN) { const s = join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe'); return existsSync(s) ? s : null; }
  return which('tar')[0] || 'tar';
}

export function preflight(root, { needPrivate = false } = {}) {
  const gpg = findGpg(), tar = findTar(), problems = [];
  if (!gpg) problems.push('gpg not found (install Git for Windows or Gpg4win, or set GPG_PATH)');
  if (!tar) problems.push('tar not found (Windows 10+ includes System32\\tar.exe)');
  const pub = join(root, 'secrets', 'backup-public-key.asc');
  if (!existsSync(pub)) problems.push('missing secrets/backup-public-key.asc');
  if (needPrivate) {
    if (!existsSync(join(root, 'secrets', 'backup-gnupg'))) problems.push('missing secrets/backup-gnupg (private keyring)');
    if (!existsSync(join(root, 'secrets', 'backup-key-passphrase.txt'))) problems.push('missing secrets/backup-key-passphrase.txt');
  }
  if (!problems.length) {
    // real roundtrip of the tools on a dummy file: tar it and encrypt it, exactly as the backup will
    const t = join(root, 'secrets', 'backups', '.preflight'); mkdirSync(join(t, 'd'), { recursive: true });
    try {
      writeFileSync(join(t, 'd', 'x.txt'), 'preflight');
      execFileSync(tar, ['-cf', join(t, 'x.tar'), '-C', join(t, 'd'), '.'], { stdio: 'pipe' });
      gpgEncrypt({ gpg, root, pub }, join(t, 'x.tar'), join(t, 'x.gpg'), join(t, 'h'));
      if (!existsSync(join(t, 'x.gpg'))) problems.push('gpg produced no output');
    } catch (e) { problems.push('tool test failed: ' + String(e.stderr || e.message).split('\n')[0]); }
    finally { rmSync(t, { recursive: true, force: true }); }
  }
  if (problems.length) { console.error('PREFLIGHT FAILED - nothing was backed up:\n - ' + problems.join('\n - ')); process.exit(1); }
  console.log(`preflight ok (gpg: ${gpg}; tar: ${tar})`);
  return { gpg, tar, pub, root };
}

// Git-for-Windows gpg is an MSYS program: it needs /c/Users/... paths (C:\... is read as relative). Gpg4win takes native paths.
const gp = (T, p) => (WIN && /[\\/]usr[\\/]bin[\\/]gpg\.exe$/i.test(T.gpg)) ? p.replace(/^([A-Za-z]):[\\/]/, (_, d) => `/${d.toLowerCase()}/`).replace(/\\/g, '/') : p;

export function gpgEncrypt(T, inFile, outFile, home) {
  mkdirSync(home, { recursive: true });
  try {
    execFileSync(T.gpg, ['--batch', '--yes', '--quiet', '--homedir', gp(T, home), '--trust-model', 'always',
      '--recipient-file', gp(T, T.pub), '-o', gp(T, outFile), '-e', gp(T, inFile)], { stdio: ['ignore', 'pipe', 'pipe'] });
  } finally { rmSync(home, { recursive: true, force: true }); }
}
export function gpgDecrypt(T, inFile, outFile) {
  execFileSync(T.gpg, ['--batch', '--yes', '--quiet', '--homedir', gp(T, join(T.root, 'secrets', 'backup-gnupg')), '--pinentry-mode', 'loopback',
    '--passphrase-file', gp(T, join(T.root, 'secrets', 'backup-key-passphrase.txt')), '-o', gp(T, outFile), '-d', gp(T, inFile)], { stdio: ['ignore', 'pipe', 'pipe'] });
}
