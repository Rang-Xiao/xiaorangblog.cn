import { readFileSync } from 'node:fs';

const math = readFileSync('public/2025/03/20/Latex数学符号备忘录/index.html', 'utf8');
const code = readFileSync('public/2025/08/14/Fancy-but-Useful-Tensor-Operations/index.html', 'utf8');

console.log('katex spans :', (math.match(/class="katex/g) || []).length);
console.log('code blocks :', (code.match(/figure class="highlight/g) || []).length);
console.log('md-copy js  :', /js\/md-copy\.js/.test(code));

const bundle = readFileSync('public/js/md-copy.js', 'utf8').replace(/\\u([0-9a-fA-F]{4})/g, (_m, h) =>
  String.fromCharCode(parseInt(h, 16))
);
console.log('bundle KB   :', (bundle.length / 1024).toFixed(1));
console.log('toc-ignore  :', bundle.includes('toc-ignore'));

const leftHtml = code.split('col-lg-2')[1] || '';
console.log('left category-bar :', /class="sidebar category-bar"/.test(code));
console.log('left in first col :', /category-bar/.test(leftHtml.slice(0, 800)));
console.log('category-list     :', (code.match(/class="category row/g) || []).length);
console.log('post links in bar :', (code.match(/class="category-post"/g) || []).length);
console.log('right toc         :', /id="toc"/.test(code));

const tocIdx = code.indexOf('id="toc"');
const barIdx = code.indexOf('category-bar');
console.log('order left->right :', barIdx > 0 && tocIdx > barIdx);

console.log('title       :', (code.match(/<title>([^<]*)<\/title>/) || [])[1]);
console.log('h2 count    :', (code.split('markdown-body')[1].match(/<h2 /g) || []).length);
