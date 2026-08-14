import { readFileSync } from 'node:fs';

const math = readFileSync('public/2025/03/20/Latex数学符号备忘录/index.html', 'utf8');
const code = readFileSync('public/2025/08/14/Fancy-but-Useful-Tensor-Operations/index.html', 'utf8');

console.log('katex spans :', (math.match(/class="katex/g) || []).length);
console.log('katex css   :', /katex(\.min)?\.css/.test(math));
console.log('code blocks :', (code.match(/figure class="highlight/g) || []).length);
console.log('hljs spans  :', (code.match(/class="hljs-/g) || []).length);
