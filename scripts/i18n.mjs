// Collects the sentences that need translating: text passed to t() and msg() in apps/web, and the messages and
// descriptions in packages/data that pages show through t().
//   node scripts/i18n.mjs            updates apps/web/messages/client-keys.json and lists what each language lacks
//   node scripts/i18n.mjs --missing <language>   prints the missing sentences as JSON, ready to translate
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const root = fileURLToPath(new URL('../', import.meta.url));
const messages = path.join(root, 'apps/web/messages');
export const translated = ['hi', 'es', 'fr', 'de', 'pt', 'id', 'ja', 'ar'];

const files = (dir) => readdirSync(dir, { withFileTypes: true, recursive: true })
  .filter((entry) => entry.isFile() && /\.tsx?$/.test(entry.name))
  .map((entry) => path.join(entry.parentPath, entry.name)).sort();

/** The texts an expression can be: a literal, or either side of a condition. */
function literals(node) {
  if (!node) return [];
  if (ts.isStringLiteralLike(node)) return [node.text];
  if (ts.isConditionalExpression(node)) return [...literals(node.whenTrue), ...literals(node.whenFalse)];
  if (ts.isParenthesizedExpression(node)) return literals(node.expression);
  if (ts.isBinaryExpression(node) && [ts.SyntaxKind.QuestionQuestionToken, ts.SyntaxKind.BarBarToken].includes(node.operatorToken.kind)) return [...literals(node.left), ...literals(node.right)];
  return [];
}

function walk(file, visit) {
  const source = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true, file.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  (function each(node) { visit(node); ts.forEachChild(node, each); })(source);
  return source;
}

const internalErrors = new Set(['Error', 'TypeError', 'LinkedInTokenServiceError', 'FeedChoiceError']);
const shownErrors = (node) => (ts.isNewExpression(node) && /Error$/.test(node.expression.getText()) && !internalErrors.has(node.expression.getText())
  ? literals(node.arguments?.[0]).filter((text) => text.includes(' ')) : []);

export function collect() {
  const all = new Set();
  const client = new Set();
  for (const file of files(path.join(root, 'apps/web')).filter((name) => !/[\\/](node_modules|\.next)[\\/]/.test(name))) {
    const inBrowser = /^'use client'/.test(readFileSync(file, 'utf8'));
    walk(file, (node) => {
      const found = ts.isCallExpression(node) && (['t', 'msg'].includes(node.expression.getText()) || node.expression.getText() === '(await getT())')
        ? literals(node.arguments[0])
        : /db-wake\.ts$/.test(file) && ts.isPropertyAssignment(node) && node.name.getText() === 'message'
          ? literals(ts.isCallExpression(node.initializer) ? node.initializer.arguments[0] : node.initializer).filter(Boolean)
          : shownErrors(node);
      for (const text of found) { all.add(text); if (inBrowser) client.add(text); }
    });
  }
  const shown = new Set(['connectionHelp', 'destinationLabel', 'tagline', 'note', 'label', 'reason', 'name', 'error']);
  for (const file of files(path.join(root, 'packages/data/src'))) {
    walk(file, (node) => {
      for (const text of shownErrors(node)) all.add(text);
      if (ts.isPropertyAssignment(node) && shown.has(node.name.getText())) {
        for (const text of literals(node.initializer)) if (text.includes(' ') || (/rss\.ts$/.test(file) && node.name.getText() === 'label')) all.add(text);
      }
      if (ts.isVariableDeclaration(node) && node.name.getText() === 'planFeatures') {
        (function each(child) { if (ts.isStringLiteral(child)) all.add(child.text); ts.forEachChild(child, each); })(node.initializer);
      }
      if (ts.isVariableDeclaration(node) && node.name.getText() === 'names' && /connect-links\.ts$/.test(file)) {
        ts.forEachChild(node.initializer, (child) => { for (const text of literals(child.initializer)) if (text.includes(' ')) all.add(text); });
      }
    });
  }
  for (const text of [...all]) if (!/\p{L}/u.test(text) || text !== text.trim()) { all.delete(text); client.delete(text); }
  return { all: [...all].sort(), client: [...client].sort() };
}

export const read = (name) => JSON.parse(readFileSync(path.join(messages, `${name}.json`), 'utf8'));

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { all, client } = collect();
  const flag = process.argv.indexOf('--missing');
  if (flag > 0) {
    const have = read(process.argv[flag + 1]);
    console.log(JSON.stringify(all.filter((key) => !Object.hasOwn(have, key)), null, 1));
  } else {
    writeFileSync(path.join(messages, 'client-keys.json'), JSON.stringify(client, null, 1) + '\n');
    console.log(`${all.length} sentences, ${client.length} used in the browser`);
    for (const language of translated) console.log(language, 'missing', all.filter((key) => !Object.hasOwn(read(language), key)).length);
  }
}
