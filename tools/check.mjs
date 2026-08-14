import { readFileSync } from 'node:fs';

const math = readFileSync('public/2025/03/20/Latex数学符号备忘录/index.html', 'utf8');
const code = readFileSync('public/2025/08/14/Fancy-but-Useful-Tensor-Operations/index.html', 'utf8');

console.log('katex spans :', (math.match(/class="katex/g) || []).length);
console.log('katex css   :', /katex(\.min)?\.css/.test(math));
console.log('code blocks :', (code.match(/figure class="highlight/g) || []).length);
console.log('hljs spans  :', (code.match(/class="hljs-/g) || []).length);
console.log('md-copy js  :', /js\/md-copy\.js/.test(code));
console.log('md-copy css :', /css\/md-copy\.css/.test(code));
console.log('seo-header  :', /id="seo-header"/.test(code));
console.log('bundle KB   :', (readFileSync('public/js/md-copy.js', 'utf8').length / 1024).toFixed(1));

const bundle = readFileSync('public/js/md-copy.js', 'utf8').replace(/\\u([0-9a-fA-F]{4})/g, (_m, h) =>
  String.fromCharCode(parseInt(h, 16))
);
for (const key of ['复制全文 Markdown', '下载 Markdown', '已复制到剪贴板', '复制失败']) {
  console.log('label       :', key, '=', bundle.includes(key));
}
