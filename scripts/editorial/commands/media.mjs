import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { CARTOONS_DIR, LIMITS, ROOT } from '../lib/config.mjs';
import { findExecutable } from '../lib/fs-utils.mjs';

export const DEFAULT_JPEG_QUALITY = 88;

function parseQuality(raw) {
  if (raw === undefined || raw === true || raw === '') return DEFAULT_JPEG_QUALITY;
  const q = Number(raw);
  if (!Number.isInteger(q) || q < 50 || q > 100) {
    throw new Error(`Invalid --quality '${raw}'; expected integer between 50 and 100.`);
  }
  return q;
}

export function cmdMedia(positionals, flags = {}) {
  const inputPath = positionals[0];
  const slug = String(flags.slug || '').trim();
  const outDir = flags.out ? path.resolve(ROOT, String(flags.out)) : CARTOONS_DIR;
  const lossless = Boolean(flags.lossless);
  const toJpg = Boolean(flags['to-jpg']);
  const quality = parseQuality(flags.quality);

  if (!inputPath || !slug) {
    throw new Error(
      'Usage: editorial-cli.mjs media <source-image-path> --slug <roast-slug> [--quality 88] [--lossless] [--to-jpg] [--out public/images/cartoons]'
    );
  }
  const absInput = path.resolve(ROOT, inputPath);
  if (!fs.existsSync(absInput)) throw new Error(`Source image not found: ${absInput}`);

  const ext = path.extname(absInput).toLowerCase();
  if (!['.jpg', '.jpeg', '.png'].includes(ext)) {
    throw new Error(`Unsupported image extension ${ext}; expected .jpg/.jpeg/.png`);
  }
  if (toJpg && lossless) {
    throw new Error('Cannot combine --to-jpg (PNG->JPEG transcode) with --lossless.');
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
  const targetExt = ext === '.jpeg' || toJpg ? '.jpg' : ext;
  const targetPath = path.join(outDir, `${slug}${targetExt}`);
  const beforeBytes = fs.statSync(absInput).size;
  let modeLabel = '';

  if (targetExt === '.jpg') {
    const jpegtran = findExecutable(['/opt/homebrew/opt/mozjpeg/bin/jpegtran', 'jpegtran']);
    const cjpeg = findExecutable(['/opt/homebrew/opt/mozjpeg/bin/cjpeg', 'cjpeg']);

    if (lossless) {
      if (!jpegtran) throw new Error('jpegtran not found (install mozjpeg)');
      const tmpLossless = `${targetPath}.lossless.tmp`;
      execFileSync(jpegtran, ['-optimize', '-progressive', '-copy', 'none', '-outfile', tmpLossless, absInput]);
      fs.renameSync(tmpLossless, targetPath);
      modeLabel = 'mozjpeg/jpegtran lossless';
    } else {
      if (!cjpeg) throw new Error('cjpeg not found (install mozjpeg)');
      const tmpQuant = `${targetPath}.cjpeg.tmp`;
      try {
        execFileSync(cjpeg, ['-quality', String(quality), '-optimize', '-progressive', '-outfile', tmpQuant, absInput]);
      } catch (err) {
        // Fallback if a custom cjpeg build lacks libpng support when --to-jpg is used
        if (ext === '.png' && sipsPath) {
          const tmpBmp = path.join(os.tmpdir(), `blocking-media-${process.pid}-${Date.now()}.bmp`);
          try {
            execFileSync(sipsPath, ['-s', 'format', 'bmp', absInput, '--out', tmpBmp], { stdio: 'ignore' });
            execFileSync(cjpeg, ['-quality', String(quality), '-optimize', '-progressive', '-outfile', tmpQuant, tmpBmp]);
          } finally {
            fs.rmSync(tmpBmp, { force: true });
          }
        } else {
          fs.rmSync(tmpQuant, { force: true });
          throw err;
        }
      }

      // Guard against re-quantizing an already-slimmed JPEG into a larger file
      if (ext !== '.png' && jpegtran) {
        const tmpLossless = `${targetPath}.lossless.tmp`;
        execFileSync(jpegtran, ['-optimize', '-progressive', '-copy', 'none', '-outfile', tmpLossless, absInput]);
        const quantSize = fs.statSync(tmpQuant).size;
        const losslessSize = fs.statSync(tmpLossless).size;
        if (losslessSize <= quantSize) {
          fs.rmSync(tmpQuant, { force: true });
          fs.renameSync(tmpLossless, targetPath);
          modeLabel = `mozjpeg/jpegtran lossless (already <= Q${quality})`;
        } else {
          fs.rmSync(tmpLossless, { force: true });
          fs.renameSync(tmpQuant, targetPath);
          modeLabel = `mozjpeg/cjpeg Q${quality}`;
        }
      } else {
        fs.renameSync(tmpQuant, targetPath);
        modeLabel = ext === '.png' ? `PNG->mozjpeg/cjpeg Q${quality}` : `mozjpeg/cjpeg Q${quality}`;
      }
    }
  } else {
    const oxipng = findExecutable(['oxipng']);
    if (!oxipng) throw new Error('oxipng not found');
    const pngquant = !lossless ? findExecutable(['pngquant']) : null;
    fs.copyFileSync(absInput, targetPath);

    if (pngquant) {
      const minQ = Math.max(50, quality - 15);
      const tmpPq = `${targetPath}.pq.png`;
      try {
        execFileSync(pngquant, [`--quality=${minQ}-${quality}`, '--speed', '1', '--strip', '--force', '--output', tmpPq, absInput]);
        if (fs.existsSync(tmpPq) && fs.statSync(tmpPq).size < beforeBytes) {
          fs.renameSync(tmpPq, targetPath);
          modeLabel = `pngquant Q${minQ}-${quality} + oxipng`;
        } else {
          fs.rmSync(tmpPq, { force: true });
          modeLabel = 'oxipng lossless';
        }
      } catch {
        fs.rmSync(tmpPq, { force: true });
        modeLabel = 'oxipng lossless';
      }
    } else {
      modeLabel = 'oxipng lossless';
      if (!lossless) {
        console.log('Tip: pass --to-jpg for opaque 16:9 cartoons (~85% smaller via MozJPEG), or `brew install pngquant` for 65%+ transparent PNG compression.');
      }
    }

    execFileSync(oxipng, ['-o', '4', '--strip', 'safe', targetPath], { stdio: 'inherit' });
  }

  const afterBytes = fs.statSync(targetPath).size;
  const saved = beforeBytes - afterBytes;
  const pct = beforeBytes > 0 ? ((saved / beforeBytes) * 100).toFixed(1) : '0.0';
  console.log(
    `Saved ${path.relative(ROOT, targetPath)} [${modeLabel}]: ${beforeBytes} B -> ${afterBytes} B (saved ${saved} B / ${pct}%)`
  );
}
