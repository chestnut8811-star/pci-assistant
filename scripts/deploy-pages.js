#!/usr/bin/env node
/* GitHub Pages への公開（gh-pages ブランチ）。npm の依存なし。
 *
 *   /usr/local/bin/node scripts/deploy-pages.js
 *
 * 流れ: テスト → ビルド（外部参照ゼロの検査つき）→ dist/ の中身だけを一時フォルダで gh-pages ブランチに
 * まとめ、origin の gh-pages に強制 push する（gh-pages は公開用で、履歴は持たない）。
 * コミットの作者名・メールは、このリポジトリの設定（git config user.name / user.email）をそのまま使う。
 * 公開リポジトリなので、メールは GitHub の noreply アドレスにしておくこと。 */
'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

const ROOT = path.join(__dirname, '..');
const DIST = path.join(ROOT, 'dist');

function git(args, cwd) {
  return execFileSync('git', args, { cwd: cwd || ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
}

function copyDir(from, to) {
  fs.mkdirSync(to, { recursive: true });
  for (const name of fs.readdirSync(from)) {
    if (name === '.DS_Store') continue;
    const a = path.join(from, name);
    const b = path.join(to, name);
    if (fs.statSync(a).isDirectory()) copyDir(a, b);
    else fs.copyFileSync(a, b);
  }
}

function main() {
  // 1. テスト
  console.log('テストを実行します…');
  execFileSync(process.execPath, ['--test', 'tests/*.test.js'], { cwd: ROOT, stdio: ['ignore', 'ignore', 'inherit'] });

  // 2. ビルド
  const build = require('./build.js');
  const result = build.build({ srcDir: path.join(ROOT, 'src'), outDir: DIST, log: () => {} });
  if (!result.ok) {
    console.error('ビルドの検査で違反があったため公開しません:');
    result.violations.forEach((v) => console.error('  [' + v.rule + '] ' + v.detail));
    process.exit(1);
  }
  console.log('ビルド成功（ビルド ID ' + result.buildId + '）');

  // 3. 公開先とコミットの作者
  const remote = git(['remote', 'get-url', 'origin']);
  const name = git(['config', 'user.name']);
  const email = git(['config', 'user.email']);
  if (!/@users\.noreply\.github\.com$/.test(email)) {
    console.error('コミットのメールが GitHub の noreply アドレスではありません（' + email + '）。公開リポジトリに個人のメールが出るので中止します。');
    process.exit(1);
  }
  const source = git(['rev-parse', '--short', 'HEAD']);

  // 4. dist/ の中身だけを一時フォルダで gh-pages にまとめて push
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pci-pages-'));
  try {
    copyDir(DIST, tmp);
    fs.writeFileSync(path.join(tmp, '.nojekyll'), '');
    git(['init', '-q', '-b', 'gh-pages'], tmp);
    git(['config', 'user.name', name], tmp);
    git(['config', 'user.email', email], tmp);
    git(['add', '-A'], tmp);
    git(['commit', '-q', '-m', 'Deploy build ' + result.buildId + ' (source ' + source + ')'], tmp);
    git(['push', '-q', '--force', remote, 'gh-pages'], tmp);
    console.log('gh-pages に公開しました（ビルド ID ' + result.buildId + '、ソース ' + source + '）');
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

main();
