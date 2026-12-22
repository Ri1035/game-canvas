import fs from 'node:fs';
import path from 'node:path';

// Recursively remove dist/ with unlinkSync/rmdirSync instead of fs.rmSync,
// avoiding a Node 24 Windows quirk where rmSync silently skips non-ASCII paths.
function removeDirContents(dirPath) {
  if (!fs.existsSync(dirPath)) return;
  for (const entry of fs.readdirSync(dirPath, { withFileTypes: true })) {
    const full = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      removeDirContents(full);
      fs.rmdirSync(full);
    } else {
      fs.unlinkSync(full);
    }
  }
}

const distDir = path.resolve(process.cwd(), 'dist');
if (fs.existsSync(distDir)) {
  removeDirContents(distDir);
  fs.rmdirSync(distDir);
}
