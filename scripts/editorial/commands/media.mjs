import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { CARTOONS_DIR, LIMITS, ROOT } from '../lib/config.mjs';
import { findExecutable } from '../lib/fs-utils.mjs';

export function cmdMedia(positionals, flags) {
  const inputPath = positionals[0];
  const slug = String(flags.slug || '').trim();
  const outDir = flags.out ? path.resolve(ROOT, String(flags.out)) : CARTOONS_DIR;
  if (!inputPath || !slug) {
    throw new Error('Usage: editorial-cli.mjs media <source-image-path> --slug <roast-slug>');
  }
  const absInput = path.resolve(ROOT, inputPath);
  if (!fs.existsSync(absInput)) throw new Error(`Source image not found: ${absInput}`);

  const ext = path.extname(absInput).toLowerCase();
  if (!['.jpg', '.jpeg', '.png'].includes(ext)) {
    throw new Error(`Unsupported image extension ${ext}; expected .jpg/.jpeg/.png`);
  }

  const sipsPath = findExecutable(['sips']);
  if (sipsPath) {
    const meta = execFileSync(sipsPath, ['-g', 'pixelWidth', '-g', 'pixelHeight', absInput], { encoding: 'utf8' });
    const w = Number(meta.match(/pixelWidth:\s*(\d+)/)?.[1] || 0);
    const h = Number(meta.match(/pixelHeight:\s*(\d+)/)?.[1] || 0);
    if (w && h) {
      const ratio = w / h;
      console.log(`Source dimensions: ${w}x${h} (aspect ${ratio.toFixed(2)}:1)`);
      if (w < LIMITS.MIN_IMAGE_WIDTH) {
        throw new Error(`Image width ${w}px is below ${LIMITS.MIN_IMAGE_WIDTH}px minimum`);
      }
      if (Math.abs(ratio - LIMITS.TARGET_ASPECT_RATIO) > LIMITS.ASPECT_TOLERANCE) {
        console.warn(`WARN: aspect ${ratio.toFixed(2)}:1 deviates from 16:9 target (1.78:1)`);
      }
    }
  }

  fs.mkdirSync(outDir, { recursive: true });
  const targetExt = ext === '.jpeg' ? '.jpg' : ext;
  const targetPath = path.join(outDir, `${slug}${targetExt}`);
  const beforeBytes = fs.statSync(absInput).size;

  if (targetExt === '.jpg') {
    const jpegtran = findExecutable(['/opt/homebrew/opt/mozjpeg/bin/jpegtran', 'jpegtran']);
    if (!jpegtran) throw new Error('jpegtran not found (install mozjpeg)');
    const tmpOut = `${targetPath}.tmp`;
    execFileSync(jpegtran, ['-optimize', '-progressive', '-copy', 'none', '-outfile', tmpOut, absInput]);
    fs.renameSync(tmpOut, targetPath);
  } else {
    const oxipng = findExecutable(['oxipng']);
    if (!oxipng) throw new Error('oxipng not found');
    fs.copyFileSync(absInput, targetPath);
    execFileSync(oxipng, ['-o', '4', '--strip', 'safe', targetPath], { stdio: 'inherit' });
  }

  const afterBytes = fs.statSync(targetPath).size;
  const saved = beforeBytes - afterBytes;
  const pct = beforeBytes > 0 ? ((saved / beforeBytes) * 100).toFixed(1) : '0.0';
  console.log(`Saved ${path.relative(ROOT, targetPath)}: ${beforeBytes} B -> ${afterBytes} B (saved ${saved} B / ${pct}%)`);
}
