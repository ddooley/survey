// Fold dist/assets/*.js and *.css into dist/index.html so the survey engine is
// one file that opens from disk. Leaves dist/index.html as the only output.
import fs from 'node:fs';
import path from 'node:path';

const dist = path.resolve('dist');
let html = fs.readFileSync(path.join(dist, 'index.html'), 'utf8');

html = html.replace(/<link rel="stylesheet"[^>]*href="\.?\/?(assets\/[^"]+\.css)"[^>]*>/g, (_, file) =>
  `<style>\n${fs.readFileSync(path.join(dist, file), 'utf8')}\n</style>`);

html = html.replace(/<script type="module"[^>]*src="\.?\/?(assets\/[^"]+\.js)"[^>]*><\/script>/g, (_, file) => {
  const js = fs.readFileSync(path.join(dist, file), 'utf8').replace(/<\/script/gi, '<\\/script');
  return `<script type="module">\n${js}\n</script>`;
});

if (/src="\.?\/?assets\//.test(html) || /href="\.?\/?assets\//.test(html)) {
  console.error('inline.mjs: some assets were not inlined');
  process.exit(1);
}
fs.writeFileSync(path.join(dist, 'index.html'), html);
fs.rmSync(path.join(dist, 'assets'), { recursive: true, force: true });
console.log(`dist/index.html: ${(html.length / 1024).toFixed(0)} KB, one file`);
