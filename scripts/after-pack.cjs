const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

function findRcedit() {
  const localAppData = process.env.LOCALAPPDATA;
  if (!localAppData) return null;
  const cacheRoot = path.join(localAppData, 'electron-builder', 'Cache', 'winCodeSign');
  if (!fs.existsSync(cacheRoot)) return null;
  for (const entry of fs.readdirSync(cacheRoot)) {
    const candidate = path.join(cacheRoot, entry, 'rcedit-x64.exe');
    if (fs.existsSync(candidate)) return candidate;
  }
  return null;
}

exports.default = async function afterPack(context) {
  if (context.electronPlatformName !== 'win32') return;
  const projectDir = context.packager.projectDir;
  const icoPath = path.join(projectDir, 'build', 'icon.ico');
  const exePath = path.join(context.appOutDir, `${context.packager.appInfo.productFilename}.exe`);
  if (!fs.existsSync(icoPath) || !fs.existsSync(exePath)) return;

  const rcedit = findRcedit();
  if (!rcedit) {
    console.warn('[afterPack] rcedit-x64.exe not found in electron-builder cache; skipping PE icon stamp.');
    return;
  }

  console.log(`[afterPack] Embedding custom icon into ${path.basename(exePath)}...`);
  execFileSync(
    rcedit,
    [
      exePath,
      '--set-icon',
      icoPath,
      '--set-version-string',
      'ProductName',
      context.packager.appInfo.productName,
      '--set-version-string',
      'FileDescription',
      context.packager.appInfo.productName,
    ],
    { stdio: 'inherit' }
  );
};
