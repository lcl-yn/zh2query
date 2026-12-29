const fs = require('fs');
const path = require('path');
const { execFileSync, spawnSync } = require('child_process');

const root = __dirname;
const dist = path.join(root, 'dist');
const pkgName = 'zh2query';
const pkg = path.join(dist, pkgName);
const version = JSON.parse(
  fs.readFileSync(path.join(root, 'manifest.json'), 'utf8')
).version;

fs.rmSync(dist, { recursive: true, force: true });
fs.mkdirSync(pkg, { recursive: true });

for (const f of [
  'manifest.json',
  'background.js',
  'content.js',
  'sidepanel.html',
  'sidepanel.js',
  'popup.html',
  'popup.js',
  'options.html',
  'options.js',
  'README.md',
]) {
  fs.copyFileSync(path.join(root, f), path.join(pkg, f));
}
fs.cpSync(path.join(root, 'shared'), path.join(pkg, 'shared'), {
  recursive: true,
});
fs.cpSync(path.join(root, 'icons'), path.join(pkg, 'icons'), {
  recursive: true,
});

const zipPath = path.join(dist, `${pkgName}-${version}.zip`);
const tarArgs = ['-a', '-c', '-f', zipPath, '-C', pkg, '.'];
try {
  // GNU tar 会把 Windows 盘符 D: 当作远程主机，需 --force-local
  execFileSync('tar', ['--force-local', ...tarArgs], { stdio: 'pipe' });
} catch {
  execFileSync('tar', tarArgs, { stdio: 'inherit' });
}

const edgeCandidates = [
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  path.join(
    process.env.LOCALAPPDATA || '',
    'Microsoft\\Edge\\Application\\msedge.exe'
  ),
];
const edge = edgeCandidates.find((p) => p && fs.existsSync(p));
if (!edge) {
  console.error('Edge not found; zip only:', zipPath);
  process.exit(1);
}

const keyPath = path.join(root, `${pkgName}.pem`);
const args = [`--pack-extension=${pkg}`];
if (fs.existsSync(keyPath)) {
  args.push(`--pack-extension-key=${keyPath}`);
}

console.log('Packing CRX with Edge...');
const result = spawnSync(edge, args, {
  encoding: 'utf8',
  timeout: 60000,
});
if (result.error) {
  console.error(result.error);
}
if (result.stdout) process.stdout.write(result.stdout);
if (result.stderr) process.stderr.write(result.stderr);
console.log('pack exit code:', result.status);

const crxPath = path.join(dist, `${pkgName}.crx`);
const pemPath = path.join(dist, `${pkgName}.pem`);
const outCrx = path.join(dist, `${pkgName}-${version}.crx`);

if (fs.existsSync(crxPath)) {
  fs.copyFileSync(crxPath, outCrx);
  // keep stable key in repo root for reproducible extension id on next pack
  if (fs.existsSync(pemPath) && !fs.existsSync(keyPath)) {
    fs.copyFileSync(pemPath, keyPath);
  }
  console.log('CRX:', outCrx);
  console.log('PEM:', fs.existsSync(keyPath) ? keyPath : pemPath);
} else {
  console.log('CRX missing. dist contents:', fs.readdirSync(dist));
}
console.log('ZIP:', zipPath);
console.log('Unpacked folder (always works in Edge):', pkg);
