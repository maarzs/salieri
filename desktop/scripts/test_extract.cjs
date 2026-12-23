const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');

const source = fs.readFileSync(require('node:path').join(__dirname,'../src/utils/extractText.ts'), 'utf8');
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
});
const extractModule = {};
new Function('exports', outputText)(extractModule);
const { extractText } = extractModule;

test('extracts HTTP(S) links in order with balanced parentheses and query strings', () => {
  const input = 'See https://example.com/a_(b)?q=1&x=2). Also http://foo.test/path.';
  assert.equal(
    extractText(input, 'links'),
    'https://example.com/a_(b)?q=1&x=2\nhttp://foo.test/path'
  );
});

test('ignores non-HTTP protocols and deduplicates in order', () => {
  const input = 'ftp://example.com ftp://example.com https://a.test https://a.test';
  assert.equal(extractText(input, 'links'), 'https://a.test');
});

test('extracts emails, deduplicates case-insensitively, and avoids URLs', () => {
  const input = 'Mail A@example.com, a@example.com; B@test.org. https://x.test/u@example.com';
  assert.equal(extractText(input, 'emails'), 'A@example.com\nB@test.org');
});

test('bounds input to 12000 characters', () => {
  const input = 'x'.repeat(12000) + ' https://late.test';
  assert.equal(extractText(input, 'links'), '');
});
