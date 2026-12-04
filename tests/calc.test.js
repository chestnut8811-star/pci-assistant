'use strict';
// PCI.calc のテスト。期待値は docs/clinical-spec.md（臨床仕様）14章の計算例と、各章の規則から決めたもの。
// 実行: /usr/local/bin/node --test tests/calc.test.js

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..');
const CALC_PATH = path.join(ROOT, 'src', 'js', 'calc.js');
const DATA_PATH = path.join(ROOT, 'src', 'js', 'data.js');
const calc = require(CALC_PATH);
const data = require(DATA_PATH);

// ---- 入力の組み立て ----------------------------------------------------

function emptyInput() {
  const boundary = () => ({ area: '', min: '', max: '' });
  const site = () => ({ lumen: boundary(), eem: boundary() });
  return { vessel: '', segment: '', sites: { prox: site(), mla: site(), dist: site() }, lesionLength: '', mlaPosition: '' };
}

// mk({ 'dist.eem.min': '3.10', lesionLength: '18', vessel: 'LAD' }) → InputState
function mk(values) {
  const input = emptyInput();
  Object.keys(values || {}).forEach((key) => {
    if (key.includes('.')) {
      const [s, b, i] = key.split('.');
      input.sites[s][b][i] = values[key];
    } else {
      input[key] = values[key];
    }
  });
  return input;
}

function st(over) {
  return Object.assign({ productId: 'generic', sizingRule: 'eem', marginMm: 0, custom: null }, over || {});
}
const XIENCE = { productId: 'xience-skypoint' };
const DIST_EEM_320 = { 'dist.eem.min': '3.10', 'dist.eem.max': '3.30' };   // 平均 3.20 → 径 3.00

function run(values, settings) { return calc.compute(mk(values), st(settings)); }
function ids(result) { return result.messages.map((m) => m.id); }
function find(result, id) { return result.messages.filter((m) => m.id === id); }
function has(result, id) { return find(result, id).length > 0; }
function one(result, id) {
  const list = find(result, id);
  assert.equal(list.length, 1, id + ' が1件: ' + JSON.stringify(ids(result)));
  return list[0];
}

// 結果のどこにも NaN・Infinity・undefined がないこと
function assertClean(value, where) {
  if (value === null) return;
  if (typeof value === 'number') { assert.ok(Number.isFinite(value), where + ' は有限の数'); return; }
  assert.notEqual(value, undefined, where + ' は undefined でない');
  if (typeof value === 'object') Object.keys(value).forEach((k) => assertClean(value[k], where + '.' + k));
}

// ======================================================================
// 臨床仕様 14章の計算例（17 件。汎用・マージン 0 mm が既定）
// ======================================================================

test('計算例 1: 遠位 EEM 最小 3.10・最大 3.30（平均 3.20）、EEM 基準 → 径 3.00 mm', () => {
  const r = run({ 'dist.eem.min': '3.10', 'dist.eem.max': '3.30' });
  assert.equal(r.sites.dist.eem.meanDiameter, 3.2);
  assert.equal(r.sites.dist.eem.method, 'minmax');
  assert.equal(r.proposal.diameter.status, 'ok');
  assert.equal(r.proposal.diameter.value, 3);
  assert.equal(r.proposal.diameter.ruleUsed, 'eem');
  assert.equal(r.proposal.diameter.roundDir, 'down');
  assert.equal(r.proposal.diameter.basisValue, 3.2);
  assert.equal(r.proposal.diameter.text, '3.00 mm（遠位参照部の平均 EEM 径 3.20 mm を切り下げ）');
  assert.deepEqual(r.proposal.diameter.candidates, [2.25, 2.5, 2.75, 3, 3.5, 4]);
});

test('計算例 2: 同じ値で製品 XIENCE Skypoint → 径 3.00 mm（3.25 > 3.20 なので選ばない）', () => {
  const r = run({ 'dist.eem.min': '3.10', 'dist.eem.max': '3.30' }, XIENCE);
  assert.equal(r.product.id, 'xience-skypoint');
  assert.ok(r.proposal.diameter.candidates.includes(3.25));
  assert.equal(r.proposal.diameter.value, 3);
});

test('計算例 3: 遠位 EEM 最小 3.20・最大 3.30（平均 3.25）、XIENCE Skypoint → 径 3.25 mm', () => {
  const r = run({ 'dist.eem.min': '3.20', 'dist.eem.max': '3.30' }, XIENCE);
  assert.equal(r.sites.dist.eem.meanDiameter, 3.25);
  assert.equal(r.proposal.diameter.value, 3.25);
});

test('計算例 4: 遠位 EEM 平均 3.245（最小 3.24・最大 3.25）、XIENCE Skypoint → 平均径は 3.25 に丸まり、径 3.25 mm', () => {
  const r = run({ 'dist.eem.min': '3.24', 'dist.eem.max': '3.25' }, XIENCE);
  assert.equal(r.sites.dist.eem.meanDiameter, 3.25);
  assert.equal(r.proposal.diameter.value, 3.25);
  assert.equal(r.proposal.diameter.text, '3.25 mm（遠位参照部の平均 EEM 径 3.25 mm を切り下げ）');
});

test('計算例 5: 遠位内腔 最小 2.60・最大 2.80（平均 2.70）、内腔基準 → 径 2.75 mm（切り上げ幅 0.05）', () => {
  const r = run({ 'dist.lumen.min': '2.60', 'dist.lumen.max': '2.80' }, { sizingRule: 'lumen' });
  assert.equal(r.sites.dist.lumen.meanDiameter, 2.7);
  assert.equal(r.proposal.diameter.value, 2.75);
  assert.equal(r.proposal.diameter.ruleUsed, 'lumen');
  assert.equal(r.proposal.diameter.roundDir, 'up');
  assert.equal(r.proposal.diameter.roundUpDelta, 0.05);
  assert.equal(r.proposal.diameter.text, '2.75 mm（遠位参照部の平均内腔径 2.70 mm を切り上げ）');
  assert.ok(!has(r, 'W4'));
});

test('計算例 6: 遠位内腔 平均 3.05、内腔基準、汎用 → 径 3.50 mm、W4（切り上げ幅 0.45 mm）', () => {
  const r = run({ 'dist.lumen.min': '3.00', 'dist.lumen.max': '3.10' }, { sizingRule: 'lumen' });
  assert.equal(r.sites.dist.lumen.meanDiameter, 3.05);
  assert.equal(r.proposal.diameter.value, 3.5);
  assert.equal(r.proposal.diameter.roundUpDelta, 0.45);
  const w4 = one(r, 'W4');
  assert.equal(w4.severity, 'warning');
  assert.equal(w4.text, '切り上げ幅 0.45 mm（EAPCI 2018 の目安は 0〜0.25 mm）。ラインナップに中間の径がありません');
  assert.deepEqual(w4.refs, ['S4']);
});

test('計算例 7: 遠位 EEM なし・内腔 平均 2.70、EEM 基準 → 内腔基準に切り替えて 2.75 mm、I2', () => {
  const r = run({ 'dist.lumen.min': '2.60', 'dist.lumen.max': '2.80' }, { sizingRule: 'eem' });
  assert.equal(r.proposal.diameter.ruleRequested, 'eem');
  assert.equal(r.proposal.diameter.ruleUsed, 'lumen');
  assert.equal(r.proposal.diameter.ruleLabel, '内腔基準');
  assert.equal(r.proposal.diameter.value, 2.75);
  const i2 = one(r, 'I2');
  assert.equal(i2.severity, 'info');
  assert.equal(i2.text, '遠位参照部の EEM がないため内腔基準で計算しました（石灰化が 90° を超えるときは EEM を計測しない [S1]）');
});

test('計算例 8: 遠位 EEM 面積 7.07 だけ → 等価円径 3.00 mm → 径 3.00 mm、I1', () => {
  const r = run({ 'dist.eem.area': '7.07' });
  assert.equal(r.sites.dist.eem.meanDiameter, 3);
  assert.equal(r.sites.dist.eem.method, 'area');
  assert.equal(r.sites.dist.eem.methodLabel, '面積から換算（要確認）');
  assert.equal(r.proposal.diameter.value, 3);
  assert.equal(r.proposal.diameter.ruleUsed, 'eem');
  const i1 = one(r, 'I1');
  assert.equal(i1.site, 'dist');
  assert.equal(i1.key, 'I1:dist.eem');
  assert.equal(i1.text, '遠位参照部 EEM の径は面積から換算した等価円径です（要確認）');
});

test('計算例 9: 病変長 18.0、XIENCE Skypoint、径 3.00 → 長さ 18 mm', () => {
  const r = run(Object.assign({ lesionLength: '18.0' }, DIST_EEM_320), XIENCE);
  assert.equal(r.proposal.diameter.value, 3);
  assert.equal(r.proposal.length.status, 'ok');
  assert.equal(r.proposal.length.required, 18);
  assert.equal(r.proposal.length.value, 18);
  assert.equal(r.proposal.length.surplus, 0);
  assert.equal(r.proposal.length.text, '18 mm');
  assert.equal(r.proposal.headline, '3.00 × 18 mm');
});

test('計算例 10: 病変長 18.1、XIENCE Skypoint、径 3.00 → 長さ 23 mm', () => {
  const r = run(Object.assign({ lesionLength: '18.1' }, DIST_EEM_320), XIENCE);
  assert.equal(r.proposal.length.required, 18.1);
  assert.equal(r.proposal.length.value, 23);
  assert.equal(r.proposal.length.surplus, 4.9);
  assert.equal(r.proposal.headline, '3.00 × 23 mm');
});

test('計算例 11: 病変長 50、XIENCE Skypoint、径 3.00 → W7（この径の最長 48 mm）', () => {
  const r = run(Object.assign({ lesionLength: '50' }, DIST_EEM_320), XIENCE);
  assert.equal(r.proposal.diameter.value, 3);
  assert.equal(r.proposal.length.status, 'no-fit');
  assert.equal(r.proposal.length.value, null);
  assert.equal(r.proposal.length.maxAvailable, 48);
  const w7 = one(r, 'W7');
  assert.equal(w7.text, '必要長 50 mm を1本で覆える長さがない（この径の最長 48 mm）');
  // 長さを選べないので、見出しと図は径だけ（帯は描かない）
  assert.equal(r.proposal.headline, '径 3.00 mm');
  assert.deepEqual(r.diagram.stent, { diameterMm: 3, lengthMm: null, label: '径 3.00 mm' });
});

test('計算例 12: 近位 EEM 平均 4.10、遠位から径 3.00（XIENCE Skypoint）、EEM 基準 → 近位 NC 目安 4.00 mm、拡張限界 3.75 mm を超えるので W6', () => {
  const r = run(Object.assign({ 'prox.eem.min': '4.00', 'prox.eem.max': '4.20' }, DIST_EEM_320), XIENCE);
  assert.equal(r.sites.prox.eem.meanDiameter, 4.1);
  assert.equal(r.proposal.diameter.value, 3);
  assert.equal(r.proposal.limit, 3.75);
  assert.equal(r.nc.prox.value, 4);
  assert.equal(r.nc.prox.ruleUsed, 'eem');
  assert.equal(r.nc.dist.value, 3);
  assert.equal(r.nc.limitCheck, 'exceed');
  assert.equal(r.nc.proxText, '近位部は 4.00 mm の NC バルーンでの後拡張を検討（参考）');
  const w6 = one(r, 'W6');
  assert.equal(w6.text, '近位部の後拡張の目安 4.00 mm が、XIENCE Skypoint 3.00 mm の拡張限界 3.75 mm（添付文書）を超えます');
  assert.ok(!has(r, 'I3'));
});

test('計算例 13: 遠位 EEM 面積 10.0・内腔面積 4.8 → PB 52.0%、W3', () => {
  const r = run({ 'dist.eem.area': '10.0', 'dist.lumen.area': '4.8' });
  assert.equal(r.sites.dist.pb, 52);
  assert.equal(calc.fmt.percent(r.sites.dist.pb), '52.0');
  assert.equal(r.sites.dist.plaqueMediaArea, 5.2);
  const w3 = one(r, 'W3');
  assert.equal(w3.site, 'dist');
  assert.equal(w3.key, 'W3:dist');
  assert.equal(w3.text, '遠位参照部の PB 52.0%: ランディングゾーンは PB 50% 未満の部位が推奨されています');
  assert.deepEqual(w3.refs, ['S4', 'S5', 'S10', 'S18']);
});

test('計算例 14: 近位内腔面積 7.0、遠位内腔面積 5.0 → 平均 RLA 6.00、相対 > 4.80、絶対 > 5.5（上回る注記なし）', () => {
  const r = run({ 'prox.lumen.area': '7.0', 'dist.lumen.area': '5.0' });
  assert.equal(r.reference.meanRla, 6);
  assert.equal(calc.fmt.area(r.reference.meanRla), '6.00');
  assert.equal(r.targets.mode, 'nonLM');
  assert.equal(r.targets.primary.relative.value, 4.8);
  assert.equal(r.targets.primary.relative.text, '> 4.80 mm²');
  assert.equal(r.targets.primary.absolute.value, 5.5);
  assert.equal(r.targets.primary.absolute.text, '> 5.5 mm²');
  // 大きい方の1行まとめ（目標 MSA）は出さない（臨床仕様 9.1、2026-12-02）
  assert.equal(r.targets.primary.target, undefined);
  assert.equal(r.targets.primary.absolute.caveat, '絶対値の基準は、小血管では達成できない場合があり、大血管ではステントの過小サイズにつながりうる [S4]');
  assert.equal(r.targets.primary.absolute.aboveReference, null);
});

test('計算例 15: 近位内腔面積 9.0、遠位内腔面積 8.0 → 平均 RLA 8.50、相対 > 6.80、絶対 > 5.5', () => {
  const r = run({ 'prox.lumen.area': '9.0', 'dist.lumen.area': '8.0' });
  assert.equal(r.reference.meanRla, 8.5);
  assert.equal(calc.fmt.area(r.reference.meanRla), '8.50');
  assert.equal(r.targets.primary.relative.value, 6.8);
  assert.equal(r.targets.primary.relative.text, '> 6.80 mm²');
  assert.equal(r.targets.primary.absolute.text, '> 5.5 mm²');
  assert.equal(r.targets.primary.absolute.aboveReference, null);
});

test('計算例 16: 同じ部位で内腔面積 8.0 > EEM 面積 7.0 → E1、その部位の PB は出さない', () => {
  ['prox', 'mla', 'dist'].forEach((s) => {
    const r = run({ [s + '.lumen.area']: '8.0', [s + '.eem.area']: '7.0' });
    const e1 = one(r, 'E1');
    assert.equal(e1.severity, 'error');
    assert.equal(e1.site, s);
    assert.equal(e1.key, 'E1:' + s);
    assert.equal(e1.text, data.SITE_LABELS[s] + ': 内腔面積が EEM 面積より大きい値です');
    assert.equal(r.sites[s].pb, null);
    assert.equal(r.sites[s].plaqueMediaArea, null);
    assert.equal(r.sites[s].invalid, true);
    assert.equal(r.diagram.sites[s].invalid, true);
  });
});

test('計算例 17: MLA 内腔面積 2.0、近位 7.0・遠位 5.0 → 面積狭窄率 66.7%（参照: 平均 RLA）', () => {
  const r = run({ 'mla.lumen.area': '2.0', 'prox.lumen.area': '7.0', 'dist.lumen.area': '5.0' });
  assert.equal(r.reference.meanRla, 6);
  assert.equal(r.reference.stenosis.value, 66.7);
  assert.equal(calc.fmt.percent(r.reference.stenosis.value), '66.7');
  assert.equal(r.reference.stenosis.refKind, 'mean');
  assert.equal(r.reference.stenosis.refLabel, '平均 RLA');
  assert.equal(r.reference.stenosis.refArea, 6);
});

// ======================================================================
// 径の提案（3章）の境界
// ======================================================================

test('EEM 基準: 平均 EEM 径がリストの径と等しければその径（W8 なし）', () => {
  [['2.25', 2.25], ['3.00', 3], ['3.49', 3], ['3.50', 3.5], ['3.99', 3.5], ['4.00', 4]].forEach(([v, expected]) => {
    const r = run({ 'dist.eem.min': v, 'dist.eem.max': v });
    assert.equal(r.proposal.diameter.value, expected, v);
    assert.equal(r.proposal.diameter.capped, false, v);
    assert.ok(!has(r, 'W8'), v);
  });
});

test('EEM 基準: リストの最小径より小さい → 提案なし＋W8', () => {
  const r = run({ 'dist.eem.min': '2.24', 'dist.eem.max': '2.24' });
  assert.equal(r.proposal.diameter.status, 'none');
  assert.equal(r.proposal.diameter.value, null);
  assert.equal(r.proposal.diameter.ruleUsed, 'eem');
  assert.equal(r.proposal.diameter.basisValue, 2.24);
  const w8 = one(r, 'W8');
  assert.equal(w8.text, '遠位参照部の EEM 径 2.24 mm がラインナップ（2.25〜4.00 mm）の範囲外です');
  assert.equal(r.proposal.diameter.reasonNone, w8.text);
  assert.equal(r.proposal.headline, null);
  assert.equal(r.proposal.limit, null);
  assert.equal(r.diagram.stent, null);
  assert.ok(!has(r, 'I3'));   // 径の提案がないので I3 は出さない
});

test('EEM 基準: リストの最大径より大きい → 最大径で頭打ち＋W8', () => {
  const r = run({ 'dist.eem.min': '4.01', 'dist.eem.max': '4.01' });
  assert.equal(r.proposal.diameter.status, 'ok');
  assert.equal(r.proposal.diameter.value, 4);
  assert.equal(r.proposal.diameter.capped, true);
  assert.equal(one(r, 'W8').text, '遠位参照部の EEM 径 4.01 mm がラインナップ（2.25〜4.00 mm）の範囲外です。ラインナップの最大径 4.00 mm で頭打ちです');
  // 製品のリストで判定する（XIENCE は 5.00 まである）
  const x = run({ 'dist.eem.min': '4.60', 'dist.eem.max': '4.60' }, XIENCE);
  assert.equal(x.proposal.diameter.value, 4.5);
  assert.ok(!has(x, 'W8'));
  const x2 = run({ 'dist.eem.min': '5.10', 'dist.eem.max': '5.10' }, XIENCE);
  assert.equal(x2.proposal.diameter.value, 5);
  assert.equal(one(x2, 'W8').text, '遠位参照部の EEM 径 5.10 mm がラインナップ（2.25〜5.00 mm）の範囲外です。ラインナップの最大径 5.00 mm で頭打ちです');
});

test('内腔基準: 平均内腔径がリストの最大径より大きい → 提案なし＋W8。等しければその径', () => {
  const over = run({ 'dist.lumen.min': '4.01', 'dist.lumen.max': '4.01' }, { sizingRule: 'lumen' });
  assert.equal(over.proposal.diameter.status, 'none');
  assert.equal(over.proposal.diameter.value, null);
  const w8 = one(over, 'W8');
  assert.equal(w8.text, '遠位参照部の内腔径 4.01 mm がラインナップ（2.25〜4.00 mm）の範囲外です');
  assert.equal(over.proposal.diameter.reasonNone, w8.text);
  const eq = run({ 'dist.lumen.min': '4.00', 'dist.lumen.max': '4.00' }, { sizingRule: 'lumen' });
  assert.equal(eq.proposal.diameter.value, 4);
  assert.equal(eq.proposal.diameter.roundUpDelta, 0);
  assert.ok(!has(eq, 'W8'));
});

test('内腔基準: 切り上げ幅 0.25 は W4 なし、0.26 は W4', () => {
  const ok = run({ 'dist.lumen.min': '3.25', 'dist.lumen.max': '3.25' }, { sizingRule: 'lumen' });
  assert.equal(ok.proposal.diameter.value, 3.5);
  assert.equal(ok.proposal.diameter.roundUpDelta, 0.25);
  assert.ok(!has(ok, 'W4'));
  const ng = run({ 'dist.lumen.min': '3.24', 'dist.lumen.max': '3.24' }, { sizingRule: 'lumen' });
  assert.equal(ng.proposal.diameter.value, 3.5);
  assert.equal(ng.proposal.diameter.roundUpDelta, 0.26);
  assert.equal(one(ng, 'W4').text, '切り上げ幅 0.26 mm（EAPCI 2018 の目安は 0〜0.25 mm）。ラインナップに中間の径がありません');
  // EEM 基準では W4 を出さない
  assert.ok(!has(run({ 'dist.eem.min': '3.24', 'dist.eem.max': '3.24' }), 'W4'));
});

test('W5: 内腔基準の提案径が遠位参照部の平均 EEM 径を上回る', () => {
  const r = run({ 'dist.lumen.min': '2.90', 'dist.lumen.max': '2.90', 'dist.eem.min': '2.95', 'dist.eem.max': '2.95' }, { sizingRule: 'lumen' });
  assert.equal(r.proposal.diameter.value, 3);
  assert.equal(one(r, 'W5').text, '提案径 3.00 mm が遠位参照部の平均 EEM 径 2.95 mm を上回ります');
  // 等しければ出さない
  const eq = run({ 'dist.lumen.min': '2.90', 'dist.lumen.max': '2.90', 'dist.eem.min': '3.00', 'dist.eem.max': '3.00' }, { sizingRule: 'lumen' });
  assert.equal(eq.proposal.diameter.value, 3);
  assert.ok(!has(eq, 'W5'));
  // EEM がなければ出さない
  assert.ok(!has(run({ 'dist.lumen.min': '2.90', 'dist.lumen.max': '2.90' }, { sizingRule: 'lumen' }), 'W5'));
});

test('内腔基準を選んでいて遠位の内腔がない → EEM があっても切り替えず提案なし（13.1 の Q9）', () => {
  const r = run(DIST_EEM_320, { sizingRule: 'lumen' });
  assert.equal(r.proposal.diameter.status, 'none');
  assert.equal(r.proposal.diameter.ruleRequested, 'lumen');
  assert.equal(r.proposal.diameter.ruleUsed, null);
  assert.equal(r.proposal.diameter.reasonNone, '内腔基準: 遠位参照部の内腔（径または面積）を入力してください');
  assert.ok(!has(r, 'I2'));
  assert.equal(r.nc.dist.value, null);
});

test('EEM 基準で遠位の内腔も EEM もない → 提案なし（I2 は出さない）', () => {
  const r = run({});
  assert.equal(r.proposal.diameter.status, 'none');
  assert.equal(r.proposal.diameter.reasonNone, '遠位参照部の内腔または EEM を入力してください');
  assert.equal(r.proposal.diameter.ruleUsed, null);
  assert.equal(r.proposal.diameter.ruleLabel, null);
  assert.equal(r.proposal.diameter.text, null);
  assert.deepEqual(r.messages, []);
});

test('I2: EEM が空欄のときだけ内腔基準に切り替える。1方向の径・面積だけの EEM があれば EEM 基準のまま', () => {
  const single = run({ 'dist.eem.max': '3.30', 'dist.lumen.min': '2.60', 'dist.lumen.max': '2.80' });
  assert.equal(single.sites.dist.eem.method, 'single');
  assert.equal(single.sites.dist.eem.methodLabel, '径（1方向）');
  assert.equal(single.proposal.diameter.ruleUsed, 'eem');
  assert.equal(single.proposal.diameter.value, 3);
  assert.ok(!has(single, 'I2'));
  const area = run({ 'dist.eem.area': '9.00', 'dist.lumen.min': '2.60', 'dist.lumen.max': '2.80' });
  assert.equal(area.proposal.diameter.ruleUsed, 'eem');
  assert.ok(!has(area, 'I2'));
  assert.ok(has(area, 'I1'));
  // 内腔を面積だけで入れたときも切り替え先として使う
  const lumenArea = run({ 'dist.lumen.area': '5.73' });   // 2√(5.73/π) = 2.701 → 2.70
  assert.equal(lumenArea.sites.dist.lumen.meanDiameter, 2.7);
  assert.equal(lumenArea.proposal.diameter.ruleUsed, 'lumen');
  assert.equal(lumenArea.proposal.diameter.value, 2.75);
  assert.deepEqual(ids(lumenArea), ['W12', 'I1', 'I2', 'I3']);   // 換算値で径を決めたので W12（臨床仕様 6章、2026-12-02）
});

test('I2 で切り替えた先でも W4・W8 を出す', () => {
  const w4 = run({ 'dist.lumen.min': '3.05', 'dist.lumen.max': '3.05' });
  assert.equal(w4.proposal.diameter.value, 3.5);
  assert.ok(has(w4, 'I2') && has(w4, 'W4'));
  const w8 = run({ 'dist.lumen.min': '4.20', 'dist.lumen.max': '4.20' });
  assert.equal(w8.proposal.diameter.status, 'none');
  assert.equal(w8.proposal.diameter.ruleUsed, 'lumen');
  assert.ok(has(w8, 'I2'));
  assert.equal(one(w8, 'W8').text, '遠位参照部の内腔径 4.20 mm がラインナップ（2.25〜4.00 mm）の範囲外です');
});

test('平均径の優先順位（2.2）: 最小・最大の平均 → 1方向 → 面積から換算 → 未計算', () => {
  const r = run({
    'prox.eem.min': '4.00', 'prox.eem.max': '4.20', 'prox.eem.area': '99',   // 径が両方あれば面積は使わない
    'mla.eem.min': '3.60',
    'dist.eem.area': '8.04'                                                  // 2√(8.04/π) = 3.1995 → 3.20
  });
  assert.equal(r.sites.prox.eem.meanDiameter, 4.1);
  assert.equal(r.sites.prox.eem.methodLabel, '径（最小・最大の平均）');
  assert.equal(r.sites.mla.eem.meanDiameter, 3.6);
  assert.equal(r.sites.mla.eem.method, 'single');
  assert.equal(r.sites.dist.eem.meanDiameter, 3.2);
  assert.equal(r.sites.dist.eem.method, 'area');
  assert.deepEqual(r.sites.dist.lumen, { area: null, min: null, max: null, meanDiameter: null, method: null, methodLabel: null });
  assert.deepEqual(find(r, 'I1').map((m) => m.key), ['I1:dist.eem']);
});

test('数値は 0.01 単位の整数で比べる（EEM 1.00〜7.00 の全値で境界が狂わない）', () => {
  const list = [225, 250, 275, 300, 350, 400];
  for (let h = 100; h <= 700; h += 1) {
    const v = (h / 100).toFixed(2);
    const expected = list.filter((d) => d <= h).pop();
    const r = calc.compute(mk({ 'dist.eem.min': v, 'dist.eem.max': v }), st());
    assert.equal(r.proposal.diameter.value, expected === undefined ? null : expected / 100, 'EEM ' + v);
    const up = list.find((d) => d >= h);
    const r2 = calc.compute(mk({ 'dist.lumen.min': h / 100, 'dist.lumen.max': h / 100 }), st({ sizingRule: 'lumen' }));
    assert.equal(r2.proposal.diameter.value, up === undefined ? null : up / 100, '内腔 ' + v);
    const belowMin = h < list[0];
    assert.equal(has(r2, 'W4'), up !== undefined && !belowMin && up - h > 25, '内腔 ' + v + ' の W4');
    assert.equal(has(r2, 'W8'), up === undefined || belowMin, '内腔 ' + v + ' の W8');
  }
});

test('平均径の丸め: (最小 + 最大) / 2 を小数第2位に四捨五入（0.5 切り上げ）', () => {
  const mean = (a, b) => run({ 'dist.eem.min': a, 'dist.eem.max': b }).sites.dist.eem.meanDiameter;
  assert.equal(mean('3.24', '3.25'), 3.25);   // 3.245
  assert.equal(mean('3.24', '3.24'), 3.24);
  assert.equal(mean('2.99', '3.00'), 3);      // 2.995 → 3.00
  assert.equal(mean('1.10', '2.20'), 1.65);
  assert.equal(mean('0.10', '0.20'), 0.15);
  // 境界: 2.995 → 3.00 になるので 3.00 を選べる
  assert.equal(run({ 'dist.eem.min': '2.99', 'dist.eem.max': '3.00' }).proposal.diameter.value, 3);
  assert.equal(run({ 'dist.eem.min': '2.99', 'dist.eem.max': '2.99' }).proposal.diameter.value, 2.75);
});

// ======================================================================
// 長さ（5章）
// ======================================================================

test('汎用: 長さは丸めずに「必要長 X mm 以上」。図は必要長の帯', () => {
  const r = run(Object.assign({ lesionLength: '18' }, DIST_EEM_320));
  assert.equal(r.proposal.length.status, 'required-only');
  assert.equal(r.proposal.length.required, 18);
  assert.equal(r.proposal.length.value, null);
  assert.equal(r.proposal.length.surplus, null);
  assert.equal(r.proposal.length.text, '必要長 18 mm 以上');
  assert.equal(r.proposal.headline, '3.00 mm × 必要長 18 mm 以上');
  assert.deepEqual(r.diagram.stent, { diameterMm: 3, lengthMm: 18, label: '3.00 mm × 必要長 18 mm 以上' });
  const r2 = run(Object.assign({ lesionLength: '18.15' }, DIST_EEM_320));
  assert.equal(r2.proposal.length.text, '必要長 18.15 mm 以上');
});

test('マージンつきの長さ: 必要長 = 病変長 + マージン', () => {
  const r = run(Object.assign({ lesionLength: '18' }, DIST_EEM_320), { productId: 'xience-skypoint', marginMm: 2 });
  assert.equal(r.proposal.length.marginMm, 2);
  assert.equal(r.proposal.length.lesionLength, 18);
  assert.equal(r.proposal.length.required, 20);
  assert.equal(r.proposal.length.value, 23);
  assert.equal(r.proposal.length.surplus, 3);
  const r2 = run(Object.assign({ lesionLength: '18.1' }, DIST_EEM_320), { productId: 'xience-skypoint', marginMm: 5 });
  assert.equal(r2.proposal.length.required, 23.1);
  assert.equal(r2.proposal.length.value, 28);
  const r3 = run(Object.assign({ lesionLength: '13' }, DIST_EEM_320), { productId: 'xience-skypoint', marginMm: 10 });
  assert.equal(r3.proposal.length.value, 23);
  const g = run(Object.assign({ lesionLength: '18' }, DIST_EEM_320), { marginMm: 3 });
  assert.equal(g.proposal.length.text, '必要長 21 mm 以上');
  // 必要長と等しい長さがあればそれを選ぶ
  const eq = run(Object.assign({ lesionLength: '23' }, DIST_EEM_320), XIENCE);
  assert.equal(eq.proposal.length.value, 23);
});

test('長さは提案径で選べる長さから選ぶ（径ごとに違う）', () => {
  // XIENCE 2.75 には 8 mm も 48 mm もない
  const d275 = { 'dist.eem.min': '2.80', 'dist.eem.max': '2.80' };
  const short = run(Object.assign({ lesionLength: '7' }, d275), XIENCE);
  assert.equal(short.proposal.diameter.value, 2.75);
  assert.equal(short.proposal.length.value, 12);
  const long = run(Object.assign({ lesionLength: '40' }, d275), XIENCE);
  assert.equal(long.proposal.length.status, 'no-fit');
  assert.equal(one(long, 'W7').text, '必要長 40 mm を1本で覆える長さがない（この径の最長 38 mm）');
  // 3.00 には 48 mm がある
  const d300 = run(Object.assign({ lesionLength: '40' }, DIST_EEM_320), XIENCE);
  assert.equal(d300.proposal.length.value, 48);
});

test('病変長がない・エラーなら長さは出さず、見出しは径だけ', () => {
  const r = run(DIST_EEM_320, XIENCE);
  assert.equal(r.proposal.length.status, 'none');
  assert.equal(r.proposal.length.required, null);
  assert.equal(r.proposal.length.text, null);
  assert.equal(r.proposal.length.maxAvailable, 48);
  assert.equal(r.proposal.headline, '径 3.00 mm');
  assert.deepEqual(r.diagram.stent, { diameterMm: 3, lengthMm: null, label: '径 3.00 mm' });
  const e = run(Object.assign({ lesionLength: 'abc' }, DIST_EEM_320), XIENCE);
  assert.equal(e.proposal.length.status, 'none');
  assert.equal(one(e, 'E4').field, 'lesionLength');
  assert.equal(e.diagram.lesionLengthMm, null);
});

test('製品を選んでいて径が未確定なら、長さは必要長だけ', () => {
  const r = run({ lesionLength: '18' }, XIENCE);
  assert.equal(r.proposal.diameter.status, 'none');
  assert.equal(r.proposal.length.status, 'required-only');
  assert.equal(r.proposal.length.text, '必要長 18 mm 以上');
  assert.equal(r.proposal.headline, null);
  assert.equal(r.diagram.stent, null);
});

// ======================================================================
// NC バルーン径の目安と拡張限界（4章）
// ======================================================================

test('NC 目安: 遠位・近位それぞれに 3章と同じ規則を NC の径リストで当てる', () => {
  const r = run({ 'prox.eem.min': '3.80', 'prox.eem.max': '3.80', 'dist.eem.min': '3.30', 'dist.eem.max': '3.30' });
  assert.deepEqual(r.nc.list, [2, 2.25, 2.5, 2.75, 3, 3.25, 3.5, 3.75, 4, 4.5, 5, 5.5, 6]);
  assert.deepEqual(r.nc.dist, { value: 3.25, ruleUsed: 'eem', basisValue: 3.3, capped: false });   // 汎用のステントは 3.00
  assert.deepEqual(r.nc.prox, { value: 3.75, ruleUsed: 'eem', basisValue: 3.8, capped: false });
  assert.equal(r.proposal.diameter.value, 3);
  assert.equal(r.nc.source.label, '参考（OCT 試験 ILUMIEN IV の方法を準用）');
  assert.equal(r.nc.source.confidence, '中');
  // 4.00 より上は 0.5 刻み
  const big = run({ 'prox.eem.min': '4.40', 'prox.eem.max': '4.40', 'dist.eem.min': '4.50', 'dist.eem.max': '4.50' });
  assert.equal(big.nc.prox.value, 4);
  assert.equal(big.nc.dist.value, 4.5);
  // 内腔基準は切り上げ
  const lumen = run({ 'prox.lumen.min': '4.10', 'prox.lumen.max': '4.10', 'dist.lumen.min': '3.30', 'dist.lumen.max': '3.30' }, { sizingRule: 'lumen' });
  assert.deepEqual(lumen.nc.prox, { value: 4.5, ruleUsed: 'lumen', basisValue: 4.1, capped: false });
  assert.equal(lumen.nc.dist.value, 3.5);
  // 近位の EEM が空欄なら内腔に切り替える
  const sw = run(Object.assign({ 'prox.lumen.min': '3.60', 'prox.lumen.max': '3.60' }, DIST_EEM_320));
  assert.deepEqual(sw.nc.prox, { value: 3.75, ruleUsed: 'lumen', basisValue: 3.6, capped: false });
});

test('NC 目安: リストの範囲外は「—」か頭打ちで、W4・W5・W8 に当たる注意は出さない（設計書 Q6）', () => {
  const low = run(Object.assign({ 'prox.eem.min': '1.90', 'prox.eem.max': '1.90' }, DIST_EEM_320));
  assert.equal(low.nc.prox.value, null);
  assert.equal(low.nc.proxText, null);
  const high = run(Object.assign({ 'prox.eem.min': '6.50', 'prox.eem.max': '6.50' }, DIST_EEM_320));
  assert.deepEqual(high.nc.prox, { value: 6, ruleUsed: 'eem', basisValue: 6.5, capped: true });
  const lumenHigh = run({ 'prox.lumen.min': '6.10', 'prox.lumen.max': '6.10', 'dist.lumen.min': '3.00', 'dist.lumen.max': '3.00' }, { sizingRule: 'lumen' });
  assert.equal(lumenHigh.nc.prox.value, null);
  [low, high, lumenHigh].forEach((r) => {
    assert.ok(!has(r, 'W4') && !has(r, 'W5') && !has(r, 'W8'), JSON.stringify(ids(r)));
  });
});

test('proxText: 近位部の目安がステント径より大きければ検討、そうでなければ「ステント径以下」', () => {
  const eq = run(Object.assign({ 'prox.eem.min': '3.10', 'prox.eem.max': '3.10' }, DIST_EEM_320));
  assert.equal(eq.nc.prox.value, 3);
  assert.equal(eq.nc.proxText, '近位部の目安はステント径以下');
  const up = run(Object.assign({ 'prox.eem.min': '3.30', 'prox.eem.max': '3.30' }, DIST_EEM_320));
  assert.equal(up.nc.proxText, '近位部は 3.25 mm の NC バルーンでの後拡張を検討（参考）');
  assert.equal(run(DIST_EEM_320).nc.proxText, null);                                           // 近位の値がない
  assert.equal(run({ 'prox.eem.min': '3.30', 'prox.eem.max': '3.30' }).nc.proxText, null);    // 径の提案がない
});

test('拡張限界と等しい NC 目安は W6 なし、超えたら W6', () => {
  const eq = run(Object.assign({ 'prox.eem.min': '3.80', 'prox.eem.max': '3.80' }, DIST_EEM_320), XIENCE);
  assert.equal(eq.nc.prox.value, 3.75);
  assert.equal(eq.proposal.limit, 3.75);
  assert.equal(eq.nc.limitCheck, 'ok');
  assert.ok(!has(eq, 'W6') && !has(eq, 'I3'));
  const over = run(Object.assign({ 'prox.eem.min': '4.00', 'prox.eem.max': '4.00' }, DIST_EEM_320), XIENCE);
  assert.equal(over.nc.prox.value, 4);
  assert.equal(over.nc.limitCheck, 'exceed');
  assert.ok(has(over, 'W6'));
  // 近位の値がなければ照合できない
  const na = run(DIST_EEM_320, XIENCE);
  assert.equal(na.nc.limitCheck, 'na');
  assert.ok(!has(na, 'W6') && !has(na, 'I3'));
  // Orsiro 3.00 の拡張限界は 4.0
  const orsiro = run(Object.assign({ 'prox.eem.min': '4.60', 'prox.eem.max': '4.60' }, DIST_EEM_320), { productId: 'orsiro-mission' });
  assert.equal(one(orsiro, 'W6').text, '近位部の後拡張の目安 4.50 mm が、Orsiro Mission 3.00 mm の拡張限界 4.00 mm（添付文書）を超えます');
  // Resolute Onyx 3.00 の拡張限界は 4.00（添文の表4。2026-12-04 に I3 から W6 の照合へ）
  const onyxEq = run(Object.assign({ 'prox.eem.min': '4.00', 'prox.eem.max': '4.00' }, DIST_EEM_320), { productId: 'resolute-onyx' });
  assert.equal(onyxEq.proposal.diameter.value, 3);
  assert.equal(onyxEq.proposal.limit, 4);
  assert.equal(onyxEq.nc.limitCheck, 'ok');
  assert.ok(!has(onyxEq, 'W6') && !has(onyxEq, 'I3'));
  const onyx = run(Object.assign({ 'prox.eem.min': '5.00', 'prox.eem.max': '5.00' }, DIST_EEM_320), { productId: 'resolute-onyx' });
  assert.equal(onyx.nc.limitCheck, 'exceed');
  assert.ok(!has(onyx, 'I3'));
  assert.equal(one(onyx, 'W6').text, '近位部の後拡張の目安 5.00 mm が、Resolute Onyx / Onyx Frontier 3.00 mm の拡張限界 4.00 mm（添付文書）を超えます');
});

test('I3: 径の提案があり拡張限界が不明のとき（汎用・カスタムで未入力）に1件', () => {
  const generic = run(DIST_EEM_320);
  assert.equal(generic.proposal.limit, null);
  assert.equal(generic.nc.limitCheck, 'unknown');
  assert.equal(one(generic, 'I3').text, '拡張限界は製品の添付文書で確認してください');
  // プリセットの6製品は、どの径にも拡張限界がある（2026-12-04 に Onyx が入って I3 は出なくなった）
  data.PRODUCTS.forEach((p) => p.sizes.forEach((s) => assert.equal(typeof s.limit, 'number', p.id + ' ' + s.d)));
  const custom = data.normalizeCustomProduct({ name: '院内', diameters: '3.0 3.5', lengths: '18', limits: { '3.5': '4.5' } }).product;
  const c = run(DIST_EEM_320, { productId: 'custom', custom });
  assert.equal(c.product.kind, 'custom');
  assert.equal(c.proposal.diameter.value, 3);
  assert.ok(has(c, 'I3'));
  // 製品別の行でも、拡張限界のない径は「不明」
  assert.deepEqual([c.products[6].id, c.products[6].limit, c.products[6].ncCheck, c.products[6].ncCheckLabel], ['custom', null, 'unknown', '不明']);
  const c2 = run({ 'dist.eem.min': '3.60', 'dist.eem.max': '3.60' }, { productId: 'custom', custom });
  assert.equal(c2.proposal.limit, 4.5);
  assert.ok(!has(c2, 'I3'));
  // 径の提案がなければ出さない
  assert.ok(!has(run({}), 'I3'));
  assert.equal(run({}).nc.limitCheck, 'na');
});

// ======================================================================
// 注意・エラー（6章）
// ======================================================================

test('W1: 径 < 1.0 または > 7.0、面積 < 0.5 または > 40、L > 150（端は範囲内）', () => {
  const none = run({
    'dist.eem.min': '1.00', 'dist.eem.max': '7.00', 'dist.eem.area': '40', 'dist.lumen.area': '0.50', lesionLength: '150'
  });
  assert.ok(!has(none, 'W1'), JSON.stringify(ids(none)));
  const r = run({
    'dist.eem.min': '0.99', 'dist.eem.max': '7.01', 'mla.lumen.area': '0.49', 'prox.eem.area': '40.01', lesionLength: '150.01'
  });
  const w1 = find(r, 'W1');
  assert.deepEqual(w1.map((m) => m.field), ['prox.eem.area', 'mla.lumen.area', 'dist.eem.min', 'dist.eem.max', 'lesionLength']);
  assert.deepEqual(w1.map((m) => m.text), [
    '近位参照部の EEM 面積 が想定範囲外です（単位・桁を確認）',
    'MLA 部位の内腔面積 が想定範囲外です（単位・桁を確認）',
    '遠位参照部の EEM 最小径 が想定範囲外です（単位・桁を確認）',
    '遠位参照部の EEM 最大径 が想定範囲外です（単位・桁を確認）',
    '病変長 が想定範囲外です（単位・桁を確認）'
  ]);
  assert.deepEqual(w1.map((m) => m.site), ['prox', 'mla', 'dist', 'dist', null]);
  assert.equal(w1[2].key, 'W1:dist.eem.min');
  // 注意なので値は計算に使う
  assert.equal(r.sites.dist.eem.meanDiameter, 4);
  assert.equal(r.proposal.diameter.value, 4);
});

test('W2: MLA 部位の内腔面積がどちらかの参照部の内腔面積より大きい', () => {
  const r = run({ 'mla.lumen.area': '6.0', 'prox.lumen.area': '7.0', 'dist.lumen.area': '5.0' });
  assert.equal(one(r, 'W2').text, 'MLA 部位の内腔面積が参照部より大きい値です（部位の取り違えがないか確認）');
  assert.ok(has(run({ 'mla.lumen.area': '6.0', 'prox.lumen.area': '5.0' }), 'W2'));
  assert.ok(!has(run({ 'mla.lumen.area': '5.0', 'prox.lumen.area': '7.0', 'dist.lumen.area': '5.0' }), 'W2'));   // 等しいときは出さない
  assert.ok(!has(run({ 'mla.lumen.area': '6.0' }), 'W2'));
});

test('W3: 参照部の PB 49.9 は出さず 50.0 から出す（丸め後の値で判定。MLA 部位は対象外）', () => {
  const below = run({ 'dist.eem.area': '10.00', 'dist.lumen.area': '5.01' });
  assert.equal(below.sites.dist.pb, 49.9);
  assert.ok(!has(below, 'W3'));
  const at = run({ 'prox.eem.area': '10.00', 'prox.lumen.area': '5.00' });
  assert.equal(at.sites.prox.pb, 50);
  assert.equal(one(at, 'W3').text, '近位参照部の PB 50.0%: ランディングゾーンは PB 50% 未満の部位が推奨されています');
  // 49.95% は 50.0% に丸まるので出す。49.94% は 49.9% で出さない
  const rounded = run({ 'dist.eem.area': '20.00', 'dist.lumen.area': '10.01' });
  assert.equal(rounded.sites.dist.pb, 50);
  assert.ok(has(rounded, 'W3'));
  const notRounded = run({ 'dist.eem.area': '16.00', 'dist.lumen.area': '8.01' });   // 49.9375%
  assert.equal(notRounded.sites.dist.pb, 49.9);
  assert.ok(!has(notRounded, 'W3'));
  // 両方の参照部で出る。MLA 部位の PB は高くても出さない
  const both = run({
    'prox.eem.area': '10', 'prox.lumen.area': '4', 'mla.eem.area': '10', 'mla.lumen.area': '2', 'dist.eem.area': '10', 'dist.lumen.area': '4.5'
  });
  assert.deepEqual(find(both, 'W3').map((m) => m.key), ['W3:prox', 'W3:dist']);
  assert.equal(both.sites.mla.pb, 80);
  assert.equal(both.sites.prox.plaqueMediaArea, 6);
});

test('W9: 対象血管が LMT のとき。LMT のときだけ 3.3 の例外の注記を足す', () => {
  const lmt = run(Object.assign({ vessel: 'LMT' }, DIST_EEM_320));
  const w9 = one(lmt, 'W9');
  assert.equal(w9.text, 'LM 病変は分岐部の戦略・POT を含めた個別の検討が必要です。本アプリの径・長さは単一血管の考え方による参考値です');
  assert.deepEqual(w9.refs, ['S4', 'S5']);
  assert.deepEqual(lmt.notes.map((n) => n.id), ['proximal-practice', 'lm-exception', 'length-measure', 'length-motion']);
  assert.equal(lmt.notes[1].text, '径が大きく変わる長い病変（例: LAD 中部〜LM）はこの方法の例外になりうる');
  ['', 'RCA', 'LAD', 'LCx'].forEach((v) => {
    const r = run(Object.assign({ vessel: v }, DIST_EEM_320));
    assert.equal(r.vessel, v);
    assert.ok(!has(r, 'W9'), v);
    assert.deepEqual(r.notes.map((n) => n.id), ['proximal-practice', 'length-measure', 'length-motion']);
  });
  assert.equal(lmt.notes[0].text, '実用的には遠位参照で径を決め、中間〜近位は後拡張で合わせる');
  assert.deepEqual(lmt.notes[0].refs, ['S4']);
});

test('W10: 遠位参照部の平均径が近位参照部より大きい（同じ境界で比較。換算値を含む）', () => {
  const eem = run({ 'prox.eem.min': '3.00', 'prox.eem.max': '3.00', 'dist.eem.min': '3.10', 'dist.eem.max': '3.10' });
  assert.equal(one(eem, 'W10').text, '遠位参照部が近位参照部より大きい値です（部位の取り違えがないか確認）');
  const lumen = run({ 'prox.lumen.min': '2.50', 'dist.lumen.min': '2.60' });
  assert.ok(has(lumen, 'W10'));
  // 両方の境界で当たっても1件
  const both = run({ 'prox.eem.min': '3.00', 'dist.eem.min': '3.10', 'prox.lumen.min': '2.50', 'dist.lumen.min': '2.60' });
  assert.equal(find(both, 'W10').length, 1);
  // 等しいとき・違う境界どうしは出さない
  assert.ok(!has(run({ 'prox.eem.min': '3.10', 'dist.eem.min': '3.10' }), 'W10'));
  assert.ok(!has(run({ 'prox.lumen.min': '2.50', 'dist.eem.min': '3.10' }), 'W10'));
  // 面積から換算した等価円径でも比べる（設計書 Q15）
  const area = run({ 'prox.eem.area': '7.07', 'dist.eem.min': '3.10', 'dist.eem.max': '3.10' });
  assert.equal(area.sites.prox.eem.meanDiameter, 3);
  assert.ok(has(area, 'W10'));
});

test('E2: 入力された径どうしで内腔の平均径 > EEM の平均径 → その部位の平均径を使う計算を止める', () => {
  const r = run({ 'dist.lumen.min': '3.30', 'dist.lumen.max': '3.30', 'dist.eem.min': '3.10', 'dist.eem.max': '3.30', 'dist.eem.area': '8.0' });
  const e2 = one(r, 'E2');
  assert.equal(e2.text, '遠位参照部: 内腔径が EEM 径より大きい値です');
  assert.equal(e2.site, 'dist');
  assert.equal(r.sites.dist.invalid, true);
  assert.equal(r.sites.dist.lumen.meanDiameter, null);
  assert.equal(r.sites.dist.eem.meanDiameter, null);
  assert.equal(r.sites.dist.eem.area, 8);              // 面積は使える
  assert.equal(r.proposal.diameter.status, 'none');    // 面積からの換算にも内腔基準にも切り替えない
  assert.equal(r.proposal.diameter.reasonNone, e2.text);
  assert.equal(r.nc.dist.value, null);
  assert.ok(!has(r, 'I2') && !has(r, 'I1') && !has(r, 'W8'));
  assert.equal(r.diagram.sites.dist.invalid, true);
  assert.equal(r.diagram.stent, null);
  // 等しいときは E2 にしない
  assert.ok(!has(run({ 'dist.lumen.min': '3.20', 'dist.eem.min': '3.20' }), 'E2'));
  // 1方向の径どうしでも比べる
  assert.ok(has(run({ 'mla.lumen.max': '3.30', 'mla.eem.min': '3.20' }), 'E2'));
  // 面積から換算した径は比べない（設計書 Q15）
  const conv = run({ 'dist.lumen.min': '3.30', 'dist.lumen.max': '3.30', 'dist.eem.area': '7.07' });
  assert.ok(!has(conv, 'E2'));
  assert.equal(conv.proposal.diameter.value, 3);
});

test('E2 が近位にあると近位の NC 目安と W10 を止める（遠位の提案は出す）', () => {
  const r = run(Object.assign({ 'prox.lumen.min': '3.00', 'prox.eem.min': '2.90' }, DIST_EEM_320), XIENCE);
  assert.equal(one(r, 'E2').site, 'prox');
  assert.equal(r.nc.prox.value, null);
  assert.equal(r.nc.proxText, null);
  assert.equal(r.nc.limitCheck, 'na');
  assert.ok(!has(r, 'W10'));
  assert.equal(r.proposal.diameter.value, 3);
  assert.equal(r.nc.dist.value, 3);
});

test('E3: 最小径 > 最大径 → その境界の平均径は使えない（面積からの換算にも切り替えない）', () => {
  const r = run({ 'dist.eem.min': '3.40', 'dist.eem.max': '3.30', 'dist.eem.area': '8.0', 'dist.lumen.min': '2.60', 'dist.lumen.max': '2.80' });
  const e3 = one(r, 'E3');
  assert.equal(e3.text, '遠位参照部 EEM: 最小径が最大径より大きい値です');
  assert.equal(e3.site, 'dist');
  assert.equal(e3.field, 'dist.eem.min');
  assert.equal(e3.key, 'E3:dist.eem');
  assert.equal(r.sites.dist.eem.meanDiameter, null);
  assert.equal(r.sites.dist.eem.method, null);
  assert.equal(r.sites.dist.eem.area, 8);
  assert.equal(r.sites.dist.invalid, false);            // invalid は E1・E2 のときだけ
  assert.equal(r.proposal.diameter.status, 'none');     // エラーのときは内腔基準へ切り替えない
  assert.equal(r.proposal.diameter.reasonNone, e3.text);
  assert.ok(!has(r, 'I1') && !has(r, 'I2'));
  assert.equal(r.sites.dist.lumen.meanDiameter, 2.7);   // 内腔の値は残る
  const lumen = run({ 'prox.lumen.min': '3.00', 'prox.lumen.max': '2.00' });
  assert.equal(one(lumen, 'E3').text, '近位参照部内腔: 最小径が最大径より大きい値です');
  assert.ok(!has(run({ 'prox.lumen.min': '3.00', 'prox.lumen.max': '3.00' }), 'E3'));
});

test('E4: 0 以下・数値でない欄。その欄を使う計算を止め、ほかの欄で代用しない', () => {
  ['0', '-3.2', 'abc', '0.004', '3.2.1', '1,234.5', '３ｍｍ'].forEach((bad) => {
    const r = run({ 'dist.eem.min': bad, 'dist.eem.max': '3.30', 'dist.eem.area': '8.0', 'dist.lumen.min': '2.70' });
    const e4 = one(r, 'E4');
    assert.equal(e4.text, '正の数値を入力してください', bad);
    assert.equal(e4.field, 'dist.eem.min');
    assert.equal(e4.site, 'dist');
    assert.equal(e4.key, 'E4:dist.eem.min');
    assert.deepEqual(r.fields['dist.eem.min'], { status: 'error', value: null });
    assert.equal(r.sites.dist.eem.meanDiameter, null, bad);   // 最大径だけ・面積からの換算で代用しない
    assert.equal(r.sites.dist.eem.max, 3.3);
    assert.equal(r.proposal.diameter.status, 'none', bad);    // 内腔基準へも切り替えない
    assert.equal(r.proposal.diameter.reasonNone, '正の数値を入力してください');
    assert.ok(!has(r, 'I2'));
  });
  // 面積の欄のエラーは、径があれば平均径には影響しない
  const area = run({ 'dist.eem.area': 'x', 'dist.eem.min': '3.10', 'dist.eem.max': '3.30', 'dist.lumen.area': '4.0' });
  assert.equal(one(area, 'E4').field, 'dist.eem.area');
  assert.equal(area.proposal.diameter.value, 3);
  assert.equal(area.sites.dist.eem.area, null);
  assert.equal(area.sites.dist.pb, null);
  // 径がなく面積がエラーなら「空欄」ではないので、内腔基準へ切り替えない
  const only = run({ 'dist.eem.area': 'x', 'dist.lumen.min': '2.70' });
  assert.equal(only.proposal.diameter.status, 'none');
  assert.ok(!has(only, 'I2'));
  // 欄ごとに1件
  const many = run({ 'prox.lumen.area': '-1', 'mla.eem.max': 'x', lesionLength: '0', mlaPosition: 'x' });
  assert.deepEqual(find(many, 'E4').map((m) => m.field), ['prox.lumen.area', 'mla.eem.max', 'lesionLength', 'mlaPosition']);
  assert.deepEqual(find(many, 'E4').map((m) => m.site), ['prox', 'mla', null, null]);
});

test('E1 の部位の面積は、平均 RLA・面積狭窄率・拡張目標・等価円径に使わない', () => {
  const r = run({
    'prox.lumen.area': '8.0', 'prox.eem.area': '7.0', 'dist.lumen.area': '5.0', 'dist.eem.area': '9.0', 'mla.lumen.area': '2.0'
  });
  assert.equal(one(r, 'E1').site, 'prox');
  assert.equal(r.sites.prox.lumen.area, null);
  assert.equal(r.sites.prox.eem.area, null);
  assert.equal(r.sites.prox.eem.meanDiameter, null);   // 面積からの等価円径も出さない
  assert.deepEqual(find(r, 'I1').map((m) => m.site), ['mla', 'dist', 'dist']);
  assert.equal(r.reference.meanRla, null);
  assert.deepEqual(r.reference.stenosis, { value: null, refKind: null, refLabel: null, refArea: null });   // 遠位だけで代用しない
  assert.equal(r.targets.primary.relative.value, null);
  assert.equal(r.targets.primary.relative.text, '両参照部の内腔面積が必要');
  assert.equal(r.targets.primary.absolute.aboveReference, null);
  assert.equal(r.nc.prox.value, null);
  assert.ok(!has(r, 'W2'));
  assert.equal(r.sites.dist.pb, 44.4);                  // ほかの部位は計算する
  // 径を入力していれば、E1 があっても平均径は使える
  const d = run({ 'dist.lumen.area': '8.0', 'dist.eem.area': '7.0', 'dist.eem.min': '3.10', 'dist.eem.max': '3.30' });
  assert.ok(has(d, 'E1'));
  assert.equal(d.proposal.diameter.value, 3);
  assert.equal(d.sites.dist.invalid, true);
  // 遠位の EEM が面積だけで E1 → 径の提案を止める（内腔基準へ切り替えない）
  const stop = run({ 'dist.lumen.area': '8.0', 'dist.eem.area': '7.0' });
  assert.equal(stop.proposal.diameter.status, 'none');
  assert.equal(stop.proposal.diameter.reasonNone, '遠位参照部: 内腔面積が EEM 面積より大きい値です');
  assert.ok(!has(stop, 'I2'));
  // 等しい面積は E1 にしない
  assert.ok(!has(run({ 'dist.lumen.area': '7.0', 'dist.eem.area': '7.0' }), 'E1'));
});

test('E5: MLA 位置 < 0 または > L。0 と L ちょうどは有効。エラーのときは図で未入力と同じ扱い', () => {
  const over = run({ lesionLength: '18', mlaPosition: '18.01' });
  const e5 = one(over, 'E5');
  assert.equal(e5.text, 'MLA 位置は 0〜病変長の範囲で入力してください');
  assert.equal(e5.field, 'mlaPosition');
  assert.equal(e5.site, null);
  assert.deepEqual(over.fields.mlaPosition, { status: 'error', value: null });
  assert.equal(over.diagram.mlaRatio, null);
  assert.equal(over.diagram.lesionLengthMm, 18);
  const neg = run({ lesionLength: '18', mlaPosition: '-1' });
  assert.ok(has(neg, 'E5') && !has(neg, 'E4'));
  assert.ok(has(run({ mlaPosition: '-1' }), 'E5'));       // L がなくても負は E5
  const zero = run({ lesionLength: '18', mlaPosition: '0' });
  assert.deepEqual(ids(zero), []);
  assert.deepEqual(zero.fields.mlaPosition, { status: 'ok', value: 0 });
  assert.equal(zero.diagram.mlaRatio, 1);                  // 遠位参照部の位置
  const full = run({ lesionLength: '18', mlaPosition: '18' });
  assert.deepEqual(ids(full), []);
  assert.equal(full.diagram.mlaRatio, 0);                  // 近位参照部の位置
  const invalid = run({ lesionLength: '18', mlaPosition: 'x' });
  assert.ok(has(invalid, 'E4') && !has(invalid, 'E5'));
  assert.equal(invalid.diagram.mlaRatio, null);
});

test('注意・情報の並び: エラー → 注意 → 情報、同じ重大度は ID 番号順、部位は近位・MLA・遠位の順', () => {
  const r = run({
    vessel: 'LMT',
    'prox.lumen.area': '8.0', 'prox.eem.area': '7.0',                     // E1 prox
    'mla.lumen.min': '3.00', 'mla.eem.min': '2.00',                       // E2 mla
    'dist.eem.min': '3.40', 'dist.eem.max': '3.30',                       // E3 dist
    'dist.lumen.area': 'x',                                               // E4 dist
    'prox.lumen.min': '0.50',                                             // W1 prox
    'mla.eem.area': '9.00',
    lesionLength: '18', mlaPosition: '20'                                 // E5
  }, XIENCE);
  assert.deepEqual(ids(r), ['E1', 'E2', 'E3', 'E4', 'E5', 'W1', 'W9']);
  const severities = r.messages.map((m) => m.severity);
  assert.deepEqual(severities, ['error', 'error', 'error', 'error', 'error', 'warning', 'warning']);
  // 同じ ID は部位の順
  const r2 = run({ 'dist.eem.area': '7.07', 'prox.eem.area': '12.57', 'mla.lumen.area': '2.0', 'mla.eem.area': '9.0', 'prox.lumen.area': '9.0' });
  assert.deepEqual(find(r2, 'I1').map((m) => m.key), ['I1:prox.lumen', 'I1:prox.eem', 'I1:mla.lumen', 'I1:mla.eem', 'I1:dist.eem']);
  // key は一意
  const keys = r2.messages.map((m) => m.key);
  assert.equal(new Set(keys).size, keys.length);
  r.messages.concat(r2.messages).forEach((m) => {
    assert.deepEqual(Object.keys(m), ['id', 'key', 'severity', 'text', 'site', 'field', 'refs']);
    assert.deepEqual(m.refs, data.MESSAGES[m.id].refs);
    assert.ok(!/\{[a-z]+\}/.test(m.text), '穴が残っていない: ' + m.text);
  });
});

// ======================================================================
// 派生値（2.3）
// ======================================================================

test('面積狭窄率: 片方の参照部だけならその値を使い、どちらを使ったかを入れる', () => {
  const prox = run({ 'mla.lumen.area': '2.0', 'prox.lumen.area': '8.0' });
  assert.deepEqual(prox.reference.stenosis, { value: 75, refKind: 'prox', refLabel: '近位参照部の内腔面積', refArea: 8 });
  assert.equal(prox.reference.meanRla, null);
  const dist = run({ 'mla.lumen.area': '2.0', 'dist.lumen.area': '5.0' });
  assert.deepEqual(dist.reference.stenosis, { value: 60, refKind: 'dist', refLabel: '遠位参照部の内腔面積', refArea: 5 });
  const none = run({ 'mla.lumen.area': '2.0' });
  assert.deepEqual(none.reference.stenosis, { value: null, refKind: null, refLabel: null, refArea: null });
  // MLA の面積がなければ値は出ない（参照の種別は入る）
  const noMla = run({ 'prox.lumen.area': '7.0', 'dist.lumen.area': '5.0' });
  assert.deepEqual(noMla.reference.stenosis, { value: null, refKind: 'mean', refLabel: '平均 RLA', refArea: 6 });
});

test('面積狭窄率: 0 % 以下になるときは値を出さない（13.1 の Q3）。参照の種別は埋める', () => {
  const equal = run({ 'mla.lumen.area': '6.0', 'prox.lumen.area': '7.0', 'dist.lumen.area': '5.0' });
  assert.deepEqual(equal.reference.stenosis, { value: null, refKind: 'mean', refLabel: '平均 RLA', refArea: 6 });
  assert.ok(has(equal, 'W2'));                 // MLA 6.0 > 遠位 5.0
  const larger = run({ 'mla.lumen.area': '9.0', 'dist.lumen.area': '5.0' });
  assert.equal(larger.reference.stenosis.value, null);
  assert.equal(larger.reference.stenosis.refKind, 'dist');
  assert.ok(has(larger, 'W2'));
  assert.equal(calc.fmt.percent(larger.reference.stenosis.value), '—');
});

test('平均 RLA と面積狭窄率の丸め（0.5 切り上げ。丸める前の値で計算する）', () => {
  const r = run({ 'prox.lumen.area': '7.01', 'dist.lumen.area': '5.00', 'mla.lumen.area': '2.00' });
  assert.equal(r.reference.meanRla, 6.01);                 // 6.005 → 6.01
  assert.equal(r.reference.stenosis.value, 66.7);          // (12.01 − 4.00) / 12.01 = 66.69%
  const half = run({ 'prox.lumen.area': '8.00', 'dist.lumen.area': '8.00', 'mla.lumen.area': '3.996' });   // 入力は 4.00 に丸まる
  assert.equal(half.sites.mla.lumen.area, 4);
  assert.equal(half.reference.stenosis.value, 50);
  const up = run({ 'dist.lumen.area': '20.00', 'mla.lumen.area': '10.01' });   // 49.95% → 50.0%
  assert.equal(up.reference.stenosis.value, 50);
  const pb = run({ 'mla.eem.area': '0.3', 'mla.lumen.area': '0.1' });           // 浮動小数点では 0.3 − 0.1 ≠ 0.2
  assert.equal(pb.sites.mla.pb, 66.7);
  assert.equal(pb.sites.mla.plaqueMediaArea, 0.2);
});

// ======================================================================
// 拡張目標（9章）
// ======================================================================

test('9.1: 平均 RLA が求まらないときは相対の行に案内を出し、絶対の行だけ出す（まとめの行は出さない）', () => {
  const r = run({ 'dist.lumen.area': '5.0' });
  assert.deepEqual(r.targets.primary.relative, { value: null, text: '両参照部の内腔面積が必要' });
  assert.deepEqual(r.targets.primary.absolute, { value: 5.5, text: '> 5.5 mm²', caveat: '絶対値の基準は、小血管では達成できない場合があり、大血管ではステントの過小サイズにつながりうる [S4]', aboveReference: null });
  assert.equal(r.targets.primary.target, undefined);
  assert.equal(r.targets.lm, null);
  assert.deepEqual(r.targets.primary.source.refs, ['S4', 'S22', 'S13']);
});

test('9.1: 平均 RLA が 5.5 mm² より小さいときだけ「上回ります」の注記（判定は表示する丸め後の平均 RLA）', () => {
  // 平均 RLA 5.495 → 表示 5.50 → 5.5 未満ではないので注記なし
  const edge = run({ 'prox.lumen.area': '5.50', 'dist.lumen.area': '5.49' });
  assert.equal(calc.fmt.area(edge.reference.meanRla), '5.50');
  assert.equal(edge.targets.primary.absolute.aboveReference, null);
  // 平均 RLA 5.485 → 表示 5.49 → 注記あり
  const below = run({ 'prox.lumen.area': '5.49', 'dist.lumen.area': '5.48' });
  assert.equal(below.targets.primary.absolute.aboveReference, '絶対値の基準（5.5 mm²）が平均 RLA（5.49 mm²）を上回ります');
  // 相対の値は丸める前の値から計算（平均 RLA 6.88 → 5.504 → 表示 5.50）
  const over = run({ 'prox.lumen.area': '6.88', 'dist.lumen.area': '6.88' });
  assert.equal(over.targets.primary.relative.text, '> 5.50 mm²');
  assert.equal(over.targets.primary.target, undefined);
});

test('9.2: ほかの基準 4 件（ULTIMATE・OPTIVUS・IVUS-XPL・CVIT 2025）の値', () => {
  const r = run(Object.assign({ 'prox.lumen.area': '7.0', 'dist.lumen.area': '5.0', lesionLength: '18' }, DIST_EEM_320), XIENCE);
  assert.deepEqual(r.targets.others.map((o) => o.id), ['ultimate', 'optivus', 'ivus-xpl', 'cvit-2025']);
  const [ultimate, optivus, xpl, cvit] = r.targets.others;
  assert.equal(ultimate.value, 4.5);                              // 遠位 RLA 5.0 × 0.9
  assert.equal(ultimate.valueText, '遠位 RLA × 0.9 = 4.50 mm²');
  assert.equal(ultimate.source.confidence, '高');
  assert.equal(optivus.value, 4.8);                               // 18 mm < 28 mm → 平均 RLA × 0.8
  assert.equal(optivus.valueText, '平均 RLA × 0.8 = 4.80 mm²（提案ステント長 18 mm: < 28 mm）');
  assert.equal(xpl.value, 5);
  assert.equal(xpl.valueText, '遠位 RLA = 5.00 mm²');
  assert.equal(xpl.source.confidence, '中');
  assert.equal(cvit.value, null);
  assert.equal(cvit.valueText, null);
  r.targets.others.forEach((o) => {
    assert.deepEqual(Object.keys(o), ['id', 'name', 'criteria', 'value', 'valueText', 'source']);
    assert.deepEqual(Object.keys(o.source), ['label', 'refs', 'confidence', 'note']);
  });
  // 値がなければ計算しない
  const empty = run({});
  assert.deepEqual(empty.targets.others.map((o) => o.value), [null, null, null, null]);
  assert.deepEqual(empty.targets.others.map((o) => o.valueText), [null, null, null, null]);
});

test('9.2 OPTIVUS: ステント長 28 mm 以上は遠位 RLA、28 mm 未満は平均 RLA × 0.8', () => {
  const areas = { 'prox.lumen.area': '7.0', 'dist.lumen.area': '5.0' };
  const optivus = (values, settings) => run(Object.assign({}, areas, DIST_EEM_320, values), settings).targets.others[1];
  // 製品あり: 選んだ長さで判定
  const s23 = optivus({ lesionLength: '23' }, XIENCE);
  assert.equal(s23.value, 4.8);
  assert.equal(s23.valueText, '平均 RLA × 0.8 = 4.80 mm²（提案ステント長 23 mm: < 28 mm）');
  const s28 = optivus({ lesionLength: '24' }, XIENCE);            // 必要長 24 → 選ぶ長さ 28
  assert.equal(s28.value, 5);
  assert.equal(s28.valueText, '遠位 RLA = 5.00 mm²（提案ステント長 28 mm: ≥ 28 mm）');
  // 汎用: 必要長で判定し、その旨を書く
  const g279 = optivus({ lesionLength: '27.9' });
  assert.equal(g279.value, 4.8);
  assert.equal(g279.valueText, '平均 RLA × 0.8 = 4.80 mm²（必要長 27.9 mm で判定: < 28 mm）');
  const g28 = optivus({ lesionLength: '28' });
  assert.equal(g28.value, 5);
  assert.equal(g28.valueText, '遠位 RLA = 5.00 mm²（必要長 28 mm で判定: ≥ 28 mm）');
  const gMargin = optivus({ lesionLength: '26' }, { marginMm: 2 });
  assert.equal(gMargin.value, 5);
  // 長さも必要長もないときは計算しない（2つの条件は criteria の文面で出る。設計書 Q8(c)）
  const none = optivus({});
  assert.equal(none.value, null);
  assert.equal(none.valueText, null);
  assert.equal(none.criteria, 'ステント長 ≥ 28 mm: MSA > 遠位 RLA ／ < 28 mm: MSA > 平均 RLA × 0.8（非 LM）');
  // 必要な面積がなければ値は出ない
  assert.equal(run(Object.assign({ 'dist.lumen.area': '5.0', lesionLength: '18' }, DIST_EEM_320)).targets.others[1].value, null);
});

test('9.3: LMT のとき primary は null、others は空、lm は 4 件（数値の計算はしない）', () => {
  const r = run({ vessel: 'LMT', 'prox.lumen.area': '9.0', 'dist.lumen.area': '8.0', lesionLength: '18' });
  assert.equal(r.targets.mode, 'LM');
  assert.equal(r.targets.primary, null);
  assert.deepEqual(r.targets.others, []);
  assert.equal(r.targets.lm.length, 4);
  assert.deepEqual(r.targets.lm.map((o) => o.name), ['EAPCI 2018 ／ RENOVATE', 'Kang 2011（韓国・SES の時代）', 'DKCRUSH VIII（IVUS-ACS も同じ値）', '相対拡張（LM）']);
  assert.equal(r.targets.lm[0].valueText, '遠位 LM > 7 mm²、近位 LM > 8 mm²');
  assert.equal(r.targets.lm[1].note, '2026 年の EAPCI/EBC LM コンセンサスが、欧米の試験から「5-6-7-8」基準に疑問を示している [S5]');
  r.targets.lm.forEach((o) => {
    assert.deepEqual(Object.keys(o), ['name', 'valueText', 'source', 'note']);
    assert.equal(o.source.confidence, '高');
  });
  assert.equal(r.reference.meanRla, 8.5);   // 派生値は計算する
});

// ======================================================================
// 製品別の候補（8章）
// ======================================================================

test('製品別の行は 6 件。各製品の径リストで同じ規則を使う', () => {
  const r = run({ 'dist.eem.min': '3.30', 'dist.eem.max': '3.30', 'prox.eem.min': '4.10', 'prox.eem.max': '4.10', lesionLength: '18.1' });
  assert.deepEqual(r.products.map((p) => p.id), ['xience-skypoint', 'synergy-xd', 'synergy-megatron', 'resolute-onyx', 'ultimaster-nagomi', 'orsiro-mission']);
  r.products.forEach((p) => {
    assert.deepEqual(Object.keys(p), ['id', 'name', 'selected', 'diameter', 'diameterStatus', 'length', 'lengthStatus', 'maxLength', 'limit', 'ncCheck', 'ncCheckLabel']);
    assert.equal(p.selected, false);   // 汎用のときはどの行も選択中でない
  });
  const [xience, xd, megatron, onyx, nagomi, orsiro] = r.products;
  // 近位 NC 目安は 4.00
  assert.deepEqual(xience, {
    id: 'xience-skypoint', name: 'XIENCE Skypoint', selected: false, diameter: 3.25, diameterStatus: 'ok',
    length: 23, lengthStatus: 'ok', maxLength: 38, limit: 3.75, ncCheck: 'exceed', ncCheckLabel: '超過'
  });
  assert.deepEqual([xd.diameter, xd.length, xd.limit, xd.ncCheckLabel], [3, 20, 4.25, '○']);
  assert.deepEqual([megatron.diameter, megatron.diameterStatus, megatron.length, megatron.lengthStatus, megatron.limit, megatron.ncCheckLabel],
    [null, 'none', null, 'none', null, '—']);   // 3.30 < 3.50（MEGATRON の最小径）
  assert.deepEqual([onyx.diameter, onyx.length, onyx.limit, onyx.ncCheck, onyx.ncCheckLabel], [3, 22, 4, 'ok', '○']);   // 4.00 = 拡張限界 4.00（2026-12-04 訂正）
  assert.deepEqual([nagomi.diameter, nagomi.length, nagomi.maxLength, nagomi.limit, nagomi.ncCheckLabel], [3, 21, 50, 4.3, '○']);
  assert.deepEqual([orsiro.diameter, orsiro.length, orsiro.limit, orsiro.ncCheckLabel], [3, 22, 4, '○']);
  // 汎用の提案は汎用のリスト（3.25 がない）
  assert.equal(r.proposal.diameter.value, 3);
});

test('製品別の行: 選択中の製品は selected、頭打ち・長さなし・近位の値なしの表示', () => {
  const r = run({ 'dist.eem.min': '4.20', 'dist.eem.max': '4.20', lesionLength: '45' }, { productId: 'ultimaster-nagomi' });
  assert.deepEqual(r.products.filter((p) => p.selected).map((p) => p.id), ['ultimaster-nagomi']);
  const byId = (id) => r.products.find((p) => p.id === id);
  assert.equal(byId('ultimaster-nagomi').diameter, 4);
  assert.equal(byId('ultimaster-nagomi').diameterStatus, 'capped');
  assert.equal(byId('ultimaster-nagomi').lengthStatus, 'no-fit');   // 4.00 は 38 mm まで
  assert.equal(byId('ultimaster-nagomi').maxLength, 38);
  assert.equal(byId('ultimaster-nagomi').ncCheckLabel, '—');        // 近位の値がない
  assert.equal(byId('resolute-onyx').ncCheckLabel, '—');            // 近位の値がない（2026-12-04 に拡張限界が入る前は「不明」）
  assert.equal(byId('xience-skypoint').diameter, 4);
  assert.equal(byId('xience-skypoint').diameterStatus, 'ok');       // XIENCE は 4.50 があるので頭打ちではない
  assert.equal(byId('xience-skypoint').length, 48);
  assert.equal(byId('synergy-megatron').diameter, 4);
  assert.equal(byId('synergy-megatron').lengthStatus, 'no-fit');
  // 選択中の行は提案と同じ
  assert.equal(r.proposal.diameter.value, 4);
  assert.equal(r.proposal.diameter.capped, true);
  assert.equal(r.proposal.length.status, 'no-fit');
  // 病変長がなければ長さは none
  run(DIST_EEM_320).products.forEach((p) => assert.equal(p.lengthStatus, 'none'));
});

test('カスタム製品があれば製品別の行は 7 件で、選べば提案に使う', () => {
  const custom = data.normalizeCustomProduct({ name: '院内<b>品</b>', diameters: '2.5 3.0 3.2', lengths: '10 20 30', limits: { '3.2': '4.0' } }).product;
  const listed = run(Object.assign({ lesionLength: '18' }, DIST_EEM_320), { custom });
  assert.equal(listed.products.length, 7);
  assert.equal(listed.products[6].id, 'custom');
  assert.equal(listed.products[6].name, '院内<b>品</b>');
  assert.equal(listed.products[6].selected, false);
  assert.equal(listed.products[6].diameter, 3.2);
  assert.equal(listed.products[6].length, 20);
  assert.equal(listed.product.id, 'generic');
  const selected = run(Object.assign({ lesionLength: '18', 'prox.eem.min': '4.60', 'prox.eem.max': '4.60' }, DIST_EEM_320), { productId: 'custom', custom });
  assert.deepEqual(selected.product, { id: 'custom', kind: 'custom', name: '院内<b>品</b>' });
  assert.equal(selected.proposal.diameter.value, 3.2);
  assert.equal(selected.proposal.length.value, 20);
  assert.equal(selected.proposal.headline, '3.20 × 20 mm');
  assert.equal(selected.products[6].selected, true);
  // カスタム製品の拡張限界は施設設定の値なので「（施設設定）」（臨床仕様 13.1）
  assert.equal(one(selected, 'W6').text, '近位部の後拡張の目安 4.50 mm が、院内<b>品</b> 3.20 mm の拡張限界 4.00 mm（施設設定）を超えます');
  // productId が custom でもカスタム製品がない・不正なら汎用として扱う
  const missing = run(DIST_EEM_320, { productId: 'custom', custom: null });
  assert.equal(missing.product.id, 'generic');
  assert.equal(missing.products.length, 6);
  const broken = run(DIST_EEM_320, { productId: 'custom', custom: { name: 'x', sizes: [{ d: 99, lengths: [1], limit: null }] } });
  assert.equal(broken.product.id, 'generic');
  assert.equal(broken.products.length, 6);
});

// ======================================================================
// 数値の解析と書式
// ======================================================================

test('parseField: 全角・カンマ小数・空白を受け付け、0.01 単位の整数にする', () => {
  const p = calc.parseField;
  assert.deepEqual(p('3.2'), { status: 'ok', hundredths: 320 });
  assert.deepEqual(p('３．２'), { status: 'ok', hundredths: 320 });       // 全角
  assert.deepEqual(p('３，２'), { status: 'ok', hundredths: 320 });       // 全角のカンマ小数
  assert.deepEqual(p('3,2'), { status: 'ok', hundredths: 320 });          // カンマ小数
  assert.deepEqual(p(' 3.2 '), { status: 'ok', hundredths: 320 });
  assert.deepEqual(p('　３ ． ２　'), { status: 'ok', hundredths: 320 }); // 全角の空白
  assert.deepEqual(p('3'), { status: 'ok', hundredths: 300 });
  assert.deepEqual(p('3.'), { status: 'ok', hundredths: 300 });
  assert.deepEqual(p('.5'), { status: 'ok', hundredths: 50 });
  assert.deepEqual(p('007.50'), { status: 'ok', hundredths: 750 });
  assert.deepEqual(p('0'), { status: 'ok', hundredths: 0 });
  assert.deepEqual(p(3.2), { status: 'ok', hundredths: 320 });            // 数値のまま渡してもよい
  assert.deepEqual(p(18), { status: 'ok', hundredths: 1800 });
  // 空欄
  ['', '   ', '　', null, undefined].forEach((v) => assert.deepEqual(p(v), { status: 'empty', hundredths: null }));
  // 負
  assert.deepEqual(p('-3.2'), { status: 'negative', hundredths: -320 });
  assert.deepEqual(p('－３．２'), { status: 'negative', hundredths: -320 });
  assert.deepEqual(p(-1), { status: 'negative', hundredths: -100 });
  // 数値でない
  ['abc', '3.2.1', '1,2,3', '1,234.5', '3,2,', '3mm', '+3', '1e3', '.', '-', '3-2', '0x10', '12345678901'].forEach((v) => {
    assert.deepEqual(p(v), { status: 'invalid', hundredths: null }, v);
  });
  [NaN, Infinity, -Infinity, {}, [], true, () => 1].forEach((v) => assert.equal(p(v).status, 'invalid'));
});

test('parseField: 小数第3位以下は四捨五入（0.5 切り上げ）。浮動小数点の誤差が出ない', () => {
  const h = (v) => calc.parseField(v).hundredths;
  assert.equal(h('3.245'), 325);
  assert.equal(h('3.2449'), 324);
  assert.equal(h('3.24500001'), 325);
  assert.equal(h('1.005'), 101);     // 1.005 * 100 = 100.49999999999999
  assert.equal(h('2.675'), 268);
  assert.equal(h('8.345'), 835);
  assert.equal(h('0.004'), 0);
  assert.equal(h('0.005'), 1);
  assert.equal(h('2.999'), 300);
  assert.equal(h('9.995'), 1000);
  assert.equal(h(0.1 + 0.2), 30);    // 0.30000000000000004
  assert.equal(h(1e-7), 0);
  for (let i = 0; i <= 5000; i += 1) {
    assert.equal(h((i / 100).toFixed(2)), i);
    assert.equal(h(i / 100), i);
  }
});

test('fmt: 径・面積は小数第2位固定、% は小数第1位固定、長さは末尾の 0 を省く、null は「—」', () => {
  const f = calc.fmt;
  assert.equal(f.diameter(3), '3.00');
  assert.equal(f.diameter(3.25), '3.25');
  assert.equal(f.diameter(2.5), '2.50');
  assert.equal(f.diameter(0.05), '0.05');
  assert.equal(f.diameter(3.245), '3.25');
  assert.equal(f.area(4.8), '4.80');
  assert.equal(f.area(13.2), '13.20');
  assert.equal(f.area(10), '10.00');
  assert.equal(f.percent(52), '52.0');
  assert.equal(f.percent(66.7), '66.7');
  assert.equal(f.percent(0), '0.0');
  assert.equal(f.percent(100), '100.0');
  assert.equal(f.length(18), '18');
  assert.equal(f.length(18.1), '18.1');
  assert.equal(f.length(18.15), '18.15');
  assert.equal(f.length(18.05), '18.05');
  assert.equal(f.length(150), '150');
  ['diameter', 'area', 'percent', 'length'].forEach((k) => {
    [null, undefined, NaN, Infinity, 'x', {}].forEach((v) => assert.equal(f[k](v), '—'));
  });
  for (let i = 0; i <= 700; i += 1) assert.equal(f.diameter(i / 100), (i / 100).toFixed(2));
});

// ======================================================================
// 結果の形・純粋さ・壊れた入力
// ======================================================================

const FULL_INPUT = {
  vessel: 'LAD', segment: '7',
  'prox.lumen.area': '9.00', 'prox.lumen.min': '3.30', 'prox.lumen.max': '3.50', 'prox.eem.area': '13.20', 'prox.eem.min': '4.00', 'prox.eem.max': '4.20',
  'mla.lumen.area': '2.00', 'mla.lumen.min': '1.50', 'mla.lumen.max': '1.70', 'mla.eem.area': '10.20', 'mla.eem.min': '3.50', 'mla.eem.max': '3.70',
  'dist.lumen.area': '5.70', 'dist.lumen.min': '2.60', 'dist.lumen.max': '2.80', 'dist.eem.area': '8.00', 'dist.eem.min': '3.10', 'dist.eem.max': '3.30',
  lesionLength: '18', mlaPosition: '6'
};

test('Result は設計書 3.5 の形', () => {
  const r = run(FULL_INPUT, XIENCE);
  assert.deepEqual(Object.keys(r), ['vessel', 'fields', 'sites', 'reference', 'product', 'proposal', 'nc', 'targets', 'products', 'messages', 'notes', 'diagram']);
  assert.equal(Object.keys(r.fields).length, 20);
  assert.deepEqual(Object.keys(r.fields), calc.FIELD_KEYS);
  assert.deepEqual(r.fields['prox.eem.area'], { status: 'ok', value: 13.2 });
  assert.deepEqual(Object.keys(r.sites), ['prox', 'mla', 'dist']);
  assert.deepEqual(r.sites.prox, {
    key: 'prox', label: '近位参照部', invalid: false,
    lumen: { area: 9, min: 3.3, max: 3.5, meanDiameter: 3.4, method: 'minmax', methodLabel: '径（最小・最大の平均）' },
    eem: { area: 13.2, min: 4, max: 4.2, meanDiameter: 4.1, method: 'minmax', methodLabel: '径（最小・最大の平均）' },
    plaqueMediaArea: 4.2, pb: 31.8
  });
  assert.equal(r.sites.mla.label, 'MLA 部位');
  assert.equal(r.sites.mla.pb, 80.4);
  assert.equal(r.sites.dist.label, '遠位参照部');
  assert.equal(r.sites.dist.pb, 28.8);
  assert.deepEqual(r.reference, { meanRla: 7.35, stenosis: { value: 72.8, refKind: 'mean', refLabel: '平均 RLA', refArea: 7.35 } });
  assert.deepEqual(r.product, { id: 'xience-skypoint', kind: 'preset', name: 'XIENCE Skypoint' });
  assert.deepEqual(Object.keys(r.proposal), ['diameter', 'length', 'limit', 'headline']);
  assert.deepEqual(r.proposal.diameter, {
    status: 'ok', value: 3, ruleRequested: 'eem', ruleUsed: 'eem', ruleLabel: 'EEM 基準', basisValue: 3.2,
    roundDir: 'down', capped: false, roundUpDelta: null,
    text: '3.00 mm（遠位参照部の平均 EEM 径 3.20 mm を切り下げ）', reasonNone: null,
    candidates: [2.25, 2.5, 2.75, 3, 3.25, 3.5, 4, 4.5, 5],
    source: { label: 'EAPCI 2018 Box 3、ILUMIEN IV（OCT 試験）', refs: ['S4', 'S6'], confidence: '高', note: null }
  });
  assert.deepEqual(r.proposal.length, {
    status: 'ok', lesionLength: 18, marginMm: 0, required: 18, value: 18, surplus: 0, maxAvailable: 48, text: '18 mm',
    source: { label: 'ILUMIEN IV（OCT 試験）', refs: ['S6'], confidence: '中', note: 'OCT 試験の方法を準用' }
  });
  assert.equal(r.proposal.limit, 3.75);
  assert.equal(r.proposal.headline, '3.00 × 18 mm');
  assert.deepEqual(Object.keys(r.nc), ['list', 'dist', 'prox', 'proxText', 'limitCheck', 'checkValue', 'checkIsBasis', 'source']);
  assert.deepEqual(Object.keys(r.targets), ['mode', 'primary', 'others', 'lm']);
  assert.deepEqual(Object.keys(r.targets.primary), ['relative', 'absolute', 'source']);
  assert.equal(r.products.length, 6);
  assert.deepEqual(ids(r), ['W6', 'I4']);   // 近位部の照合値が提案径より大きいので I4（臨床仕様 4章、2026-12-02）
  r.notes.forEach((n) => assert.deepEqual(Object.keys(n), ['id', 'text', 'refs']));
  assertClean(r, 'result');
});

test('result.diagram は設計書 7.3 の形（DiagramModel）', () => {
  const r = run(FULL_INPUT, XIENCE);
  assert.deepEqual(r.diagram, {
    sites: {
      prox: {
        lumenD: 3.4, eemD: 4.1, lumenArea: 9, eemArea: 13.2, pb: 31.8, invalid: false,
        lumenShape: { area: 9, min: 3.3, max: 3.5 }, eemShape: { area: 13.2, min: 4, max: 4.2 }, inputError: false
      },
      mla: {
        lumenD: 1.6, eemD: 3.6, lumenArea: 2, eemArea: 10.2, pb: 80.4, invalid: false,
        lumenShape: { area: 2, min: 1.5, max: 1.7 }, eemShape: { area: 10.2, min: 3.5, max: 3.7 }, inputError: false
      },
      dist: {
        lumenD: 2.7, eemD: 3.2, lumenArea: 5.7, eemArea: 8, pb: 28.8, invalid: false,
        lumenShape: { area: 5.7, min: 2.6, max: 2.8 }, eemShape: { area: 8, min: 3.1, max: 3.3 }, inputError: false
      }
    },
    lesionLengthMm: 18,
    lesionLengthError: false,
    mlaRatio: (18 - 6) / 18,
    stent: { diameterMm: 3, lengthMm: 18, label: '3.00 × 18 mm' }
  });
  assert.equal(r.diagram.stent.label, r.proposal.headline);
  // 何も入力していないとき
  const empty = run({});
  const none = { area: null, min: null, max: null };
  const blank = {
    lumenD: null, eemD: null, lumenArea: null, eemArea: null, pb: null, invalid: false,
    lumenShape: none, eemShape: none, inputError: false
  };
  assert.deepEqual(empty.diagram, { sites: { prox: blank, mla: blank, dist: blank }, lesionLengthMm: null, lesionLengthError: false, mlaRatio: null, stent: null });
  // MLA 位置がなければ mlaRatio は null（図が病変長の半分の位置に描く）
  assert.equal(run({ lesionLength: '18' }).diagram.mlaRatio, null);
  assert.equal(run({ mlaPosition: '6' }).diagram.mlaRatio, null);
  assert.equal(run({ lesionLength: '20', mlaPosition: '5' }).diagram.mlaRatio, 0.75);
});

test('result.diagram の入力値（lumenShape・eemShape）と入力エラーの目印（inputError）', () => {
  // 矛盾があっても、図には入力のまま渡す（計算に使う値は今までどおり捨てる）
  const e3 = run({ 'mla.lumen.min': '1.90', 'mla.lumen.max': '1.40', 'mla.eem.min': '3.5', 'mla.eem.max': '3.7' });
  assert.deepEqual(e3.diagram.sites.mla.lumenShape, { area: null, min: 1.9, max: 1.4 });
  assert.equal(e3.diagram.sites.mla.inputError, true);
  assert.equal(e3.diagram.sites.mla.lumenD, null);
  assert.equal(e3.diagram.sites.prox.inputError, false);
  const e1 = run({ 'dist.lumen.area': '9', 'dist.eem.area': '8' });
  assert.deepEqual(e1.diagram.sites.dist.lumenShape, { area: 9, min: null, max: null });
  assert.deepEqual(e1.diagram.sites.dist.eemShape, { area: 8, min: null, max: null });
  assert.equal(e1.diagram.sites.dist.inputError, true);
  assert.equal(e1.diagram.sites.dist.lumenArea, null);
  const e2 = run({ 'prox.lumen.min': '4.0', 'prox.lumen.max': '4.2', 'prox.eem.min': '3.5', 'prox.eem.max': '3.7' });
  assert.equal(e2.diagram.sites.prox.inputError, true);
  assert.deepEqual(e2.diagram.sites.prox.lumenShape, { area: null, min: 4, max: 4.2 });
  // W11（面積からの換算を含む比較）も「入力を確認」で描く
  const w11 = run({ 'dist.lumen.area': '9.0', 'dist.eem.min': '3.0', 'dist.eem.max': '3.2' });
  assert.ok(has(w11, 'W11'));
  assert.equal(w11.diagram.sites.dist.inputError, true);
  // 数値でない欄・0 以下の欄（E4）は図に渡さず、その部位は「入力を確認」にする（計算もその境界を使わない）
  const e4 = run({ 'mla.eem.min': 'x', 'mla.eem.max': '3.7', 'mla.lumen.area': '-1' });
  assert.deepEqual(e4.diagram.sites.mla.eemShape, { area: null, min: null, max: 3.7 });
  assert.deepEqual(e4.diagram.sites.mla.lumenShape, { area: null, min: null, max: null });
  assert.equal(e4.diagram.sites.mla.inputError, true);
  assert.equal(e4.diagram.sites.prox.inputError, false);
  assert.equal(run({ 'prox.lumen.min': '0' }).diagram.sites.prox.inputError, true);
  // 病変長が数値でない → 見取り図に「入力を確認」
  assert.equal(run({ lesionLength: 'abc' }).diagram.lesionLengthError, true);
  assert.equal(run({ lesionLength: '0' }).diagram.lesionLengthError, true);
  assert.equal(run({ lesionLength: '18' }).diagram.lesionLengthError, false);
  assert.equal(run({}).diagram.lesionLengthError, false);
});

test('何も入力していないときの結果', () => {
  const r = calc.compute(emptyInput(), st());
  assert.deepEqual(r.messages, []);
  Object.keys(r.fields).forEach((k) => assert.deepEqual(r.fields[k], { status: 'empty', value: null }));
  assert.equal(r.proposal.diameter.status, 'none');
  assert.equal(r.proposal.length.status, 'none');
  assert.equal(r.proposal.headline, null);
  assert.deepEqual(r.nc.dist, { value: null, ruleUsed: null, basisValue: null, capped: false });
  assert.equal(r.nc.limitCheck, 'na');
  assert.equal(r.products.length, 6);
  r.products.forEach((p) => assert.deepEqual([p.diameter, p.diameterStatus, p.ncCheckLabel], [null, 'none', '—']));
  assert.deepEqual(r.notes.map((n) => n.id), ['proximal-practice', 'length-measure', 'length-motion']);
  assertClean(r, 'result');
});

test('同じ入力に同じ結果を返し、入力と設定を書き換えない', () => {
  const deepFreeze = (o) => { Object.values(o).forEach((v) => { if (v && typeof v === 'object') deepFreeze(v); }); return Object.freeze(o); };
  const custom = data.normalizeCustomProduct({ name: '院内', diameters: '3.0 3.5', lengths: '18 28', limits: {} }).product;
  const input = deepFreeze(mk(FULL_INPUT));
  const settings = deepFreeze(st({ productId: 'custom', custom, marginMm: 3 }));
  const before = JSON.stringify([input, settings]);
  const a = calc.compute(input, settings);
  const b = calc.compute(input, settings);
  assert.deepEqual(a, b);
  assert.equal(JSON.stringify(a), JSON.stringify(b));
  assert.equal(JSON.stringify([input, settings]), before);
  // 結果を書き換えても次の結果と定数に影響しない
  a.messages.length = 0;
  a.nc.list.push(99);
  a.proposal.diameter.candidates.push(99);
  a.proposal.diameter.source.refs.push('X');
  a.notes[0].refs.push('X');
  a.targets.others[0].source.refs.push('X');
  const c = calc.compute(input, settings);
  assert.deepEqual(c, b);
  assert.equal(data.NC_DIAMETERS.length, 13);
  // 文字列でも数値でも同じ結果
  const asNumbers = mk(FULL_INPUT);
  ['prox', 'mla', 'dist'].forEach((s) => ['lumen', 'eem'].forEach((bk) => ['area', 'min', 'max'].forEach((i) => {
    asNumbers.sites[s][bk][i] = Number(asNumbers.sites[s][bk][i]);
  })));
  asNumbers.lesionLength = 18;
  asNumbers.mlaPosition = 6;
  assert.deepEqual(calc.compute(asNumbers, st(XIENCE)), run(FULL_INPUT, XIENCE));
});

test('不正な設定は既定値扱い（汎用・EEM 基準・マージン 0）', () => {
  const base = run(Object.assign({ lesionLength: '18' }, DIST_EEM_320));
  [undefined, null, 'x', 5, [], {}, { productId: 'nope', sizingRule: 'x', marginMm: '3', custom: 'x' },
    { productId: 5, sizingRule: null, marginMm: -1 }, { marginMm: 11 }, { marginMm: 2.5 }, { marginMm: NaN }, { marginMm: Infinity },
    { productId: 'constructor' }, { productId: '__proto__' }, { custom: { sizes: 'x' } }, { custom: [] }].forEach((settings) => {
    const r = calc.compute(mk(Object.assign({ lesionLength: '18' }, DIST_EEM_320)), settings);
    assert.deepEqual(r, base, JSON.stringify(settings));
  });
  assert.equal(calc.compute(mk({ lesionLength: '18' }), { marginMm: 10 }).proposal.length.required, 28);
  assert.equal(calc.compute(mk({ lesionLength: '18' }), { marginMm: 0 }).proposal.length.required, 18);
});

test('でたらめな入力でも例外を投げず、Result の形を返す', () => {
  const empty = calc.compute(emptyInput(), st());
  const throwing = new Proxy({}, { get() { throw new Error('boom'); } });
  const getter = {};
  Object.defineProperty(getter, 'sites', { get() { throw new Error('boom'); }, enumerable: true });
  const asEmpty = [undefined, null, 0, 1, 'x', true, [], {}, () => 1, { sites: null }, { sites: 5 }, { sites: 'x' }, { sites: [] },
    { sites: { prox: null, mla: 'x', dist: 7 } }, { sites: { prox: { lumen: null, eem: 'x' } } },
    { vessel: 5 }, { vessel: 'XXX' }, { vessel: ['LMT'] }, { segment: {} }, { unknown: 1 }, throwing, getter];
  asEmpty.forEach((input) => {
    let r;
    assert.doesNotThrow(() => { r = calc.compute(input, st()); });
    assert.deepEqual(r, empty);
  });
  // 欄に数値・文字列以外が入っていたら、その欄は E4
  const odd = [{}, [], true, () => 1, NaN, Infinity, { toString() { throw new Error('boom'); } }];
  odd.forEach((value) => {
    let r;
    assert.doesNotThrow(() => { r = calc.compute(mk({ 'dist.eem.min': value, lesionLength: value, mlaPosition: value }), st()); });
    assert.deepEqual(find(r, 'E4').map((m) => m.field), ['dist.eem.min', 'lesionLength', 'mlaPosition']);
    assertClean(r, 'result');
  });
  // 設定も入力も壊れている
  [[throwing, throwing], [null, throwing], [undefined, undefined], [5, 'x'],
    [{ sites: { dist: { eem: { min: '9'.repeat(400), max: '1e999', area: '-0' } } } }, { custom: throwing }]].forEach(([input, settings]) => {
    let r;
    assert.doesNotThrow(() => { r = calc.compute(input, settings); });
    assert.deepEqual(Object.keys(r), Object.keys(empty));
    assertClean(r, 'result');
  });
  assert.doesNotThrow(() => calc.compute());
});

test('極端な値でも NaN・Infinity を出さない', () => {
  const values = ['0.01', '999999999', '0.005', '7.00', '40'];
  values.forEach((v) => {
    const all = {};
    calc.FIELD_KEYS.forEach((k) => { all[k] = v; });
    ['eem', 'lumen'].forEach((rule) => {
      const r = run(all, { productId: 'xience-skypoint', sizingRule: rule, marginMm: 10 });
      assertClean(r, 'result(' + v + ')');
      assert.doesNotThrow(() => JSON.stringify(r));
    });
  });
});

// ======================================================================
// モジュールの形
// ======================================================================

function stripComments(text) {
  return text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|\s)\/\/.*$/gm, '$1');
}

test('DOM・保存・時刻・乱数に触れず、import/export を使わない', () => {
  const code = stripComments(fs.readFileSync(CALC_PATH, 'utf8'));
  ['document', 'localStorage', 'sessionStorage', 'navigator', 'Date', 'Math.random', 'setTimeout', 'fetch('].forEach((word) => {
    assert.ok(!code.includes(word), word + ' を使わない');
  });
  assert.doesNotMatch(code, /^\s*(import|export)\s/m);
  const windowLines = code.split('\n').filter((l) => l.includes('window'));
  assert.equal(windowLines.length, 2);
  assert.ok(windowLines[0].includes('window.PCI.calc = api'));
  assert.ok(windowLines[1].includes("typeof window !== 'undefined' ? window : this"));
});

test('ブラウザ（classic script）では data.js のあとに読み込むと window.PCI.calc に登録される', () => {
  const sandbox = { window: {} };
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(DATA_PATH, 'utf8'), sandbox);
  vm.runInContext(fs.readFileSync(CALC_PATH, 'utf8'), sandbox);
  const browserCalc = sandbox.window.PCI.calc;
  assert.equal(typeof browserCalc.compute, 'function');
  assert.equal(typeof browserCalc.parseField, 'function');
  assert.deepEqual(Object.keys(browserCalc.fmt), ['diameter', 'area', 'percent', 'length']);
  const r = browserCalc.compute(mk(Object.assign({ lesionLength: '18.1' }, DIST_EEM_320)), st(XIENCE));
  assert.equal(r.proposal.headline, '3.00 × 23 mm');
  assert.equal(JSON.stringify(r), JSON.stringify(run(Object.assign({ lesionLength: '18.1' }, DIST_EEM_320), XIENCE)));
});

// ======================================================================
// 性質の確認（決まった種の擬似乱数で作った入力。毎回同じ入力になる）
// ======================================================================

function makeRandom(seed) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;   // 線形合同法
    return state / 4294967296;
  };
}

test('性質: どの入力でも例外・NaN がなく、提案は規則どおり（3章・5章）で、並びと再現性が保たれる', () => {
  const rand = makeRandom(20261202);
  const pick = (list) => list[Math.floor(rand() * list.length)];
  const fieldValue = (lo, hi) => {
    const x = rand();
    if (x < 0.25) return '';
    if (x < 0.30) return pick(['abc', '-1', '0', '１２', '3,5', ' 4.2 ', '1e3', '99999']);
    return (lo + rand() * (hi - lo)).toFixed(pick([0, 1, 2, 2, 2, 3]));
  };
  const custom = data.normalizeCustomProduct({ name: '院内', diameters: '2.0 2.4 3.1 3.6 4.2', lengths: '10 14 22 36', limits: { '3.1': '3.9' } }).product;
  const productIds = ['generic', 'custom'].concat(data.PRODUCTS.map((p) => p.id));
  const severityRank = { error: 0, warning: 1, info: 2 };

  for (let n = 0; n < 3000; n += 1) {
    const values = { vessel: pick(['', 'RCA', 'LMT', 'LAD', 'LCx']) };
    calc.FIELD_KEYS.forEach((key) => {
      if (key === 'lesionLength') values[key] = fieldValue(1, 60);
      else if (key === 'mlaPosition') values[key] = fieldValue(0, 60);
      else if (key.endsWith('.area')) values[key] = fieldValue(1, 20);
      else values[key] = fieldValue(1.5, 5.5);
    });
    const settings = { productId: pick(productIds), sizingRule: pick(['eem', 'lumen']), marginMm: pick([0, 0, 2, 5, 10]), custom };
    const input = mk(values);
    const label = 'n=' + n + ' ' + JSON.stringify([values, settings.productId, settings.sizingRule, settings.marginMm]);
    let r;
    assert.doesNotThrow(() => { r = calc.compute(input, settings); }, label);
    assertClean(r, 'result');
    assert.deepEqual(calc.compute(input, settings), r, label);

    // 径: 候補の中から、EEM 基準は「以下で最大」、内腔基準は「以上で最小」
    const d = r.proposal.diameter;
    const product = data.getProduct(r.product.id, custom);
    assert.deepEqual(d.candidates, product.sizes.map((s) => s.d), label);
    const hundredths = (x) => Math.round(x * 100);
    if (d.status === 'ok') {
      assert.ok(d.candidates.includes(d.value), label);
      const basis = hundredths(d.basisValue);
      const cands = d.candidates.map(hundredths);
      let w8Expected = d.capped;
      if (d.ruleUsed === 'eem') {
        assert.equal(hundredths(d.value), Math.max(...cands.filter((c) => c <= basis)), label);
        assert.equal(d.capped, basis > Math.max(...cands), label);
        assert.equal(hundredths(d.basisValue), hundredths(r.sites.dist.eem.meanDiameter), label);
      } else {
        assert.equal(hundredths(d.value), Math.min(...cands.filter((c) => c >= basis)), label);
        assert.equal(hundredths(d.roundUpDelta), hundredths(d.value) - basis, label);
        const belowMin = basis < Math.min(...cands);   // 最小径未満の内腔は W4 ではなく W8（臨床仕様 6章の補足）
        w8Expected = belowMin;
        assert.equal(has(r, 'W4'), !belowMin && hundredths(d.value) - basis > 25, label);
        assert.equal(hundredths(d.basisValue), hundredths(r.sites.dist.lumen.meanDiameter), label);
      }
      assert.equal(has(r, 'W8'), w8Expected, label);
      assert.equal(r.diagram.stent.diameterMm, d.value, label);
      assert.equal(r.diagram.stent.label, r.proposal.headline, label);
    } else {
      assert.equal(d.value, null, label);
      assert.equal(typeof d.reasonNone, 'string', label);
      assert.equal(r.proposal.headline, null, label);
      assert.equal(r.diagram.stent, null, label);
    }
    if (d.ruleUsed !== null && d.ruleUsed !== d.ruleRequested) {
      assert.equal(d.ruleRequested, 'eem', label);
      assert.ok(has(r, 'I2'), label);
    } else {
      assert.ok(!has(r, 'I2'), label);
    }

    // 長さ: 提案径で選べる長さのうち、必要長以上で最短
    const len = r.proposal.length;
    if (len.lesionLength !== null) assert.equal(hundredths(len.required), hundredths(len.lesionLength) + settings.marginMm * 100, label);
    if (len.status === 'ok') {
      const size = product.sizes.find((s) => s.d === d.value);
      assert.equal(len.value, Math.min(...size.lengths.filter((x) => hundredths(x) >= hundredths(len.required))), label);
    }
    if (len.status === 'no-fit') {
      const size = product.sizes.find((s) => s.d === d.value);
      assert.ok(size.lengths.every((x) => hundredths(x) < hundredths(len.required)), label);
      assert.ok(has(r, 'W7'), label);
    } else {
      assert.ok(!has(r, 'W7'), label);
    }
    assert.equal(len.status === 'required-only', len.required !== null && (r.product.kind === 'generic' || d.status !== 'ok'), label);

    // 部位: 矛盾した値は残らない。PB は 0〜100
    ['prox', 'mla', 'dist'].forEach((s) => {
      const site = r.sites[s];
      if (site.lumen.area !== null && site.eem.area !== null) assert.ok(site.lumen.area <= site.eem.area, label);
      if (site.pb !== null) assert.ok(site.pb >= 0 && site.pb <= 100, label);
      const entered = (b) => b.method === 'minmax' || b.method === 'single';
      if (entered(site.lumen) && entered(site.eem)) assert.ok(site.lumen.meanDiameter <= site.eem.meanDiameter, label);
      assert.equal(site.invalid, find(r, 'E1').some((m) => m.site === s) || find(r, 'E2').some((m) => m.site === s), label);
    });
    if (r.reference.stenosis.value !== null) assert.ok(r.reference.stenosis.value > 0 && r.reference.stenosis.value <= 100, label);
    if (r.diagram.mlaRatio !== null) assert.ok(r.diagram.mlaRatio >= 0 && r.diagram.mlaRatio <= 1, label);

    // 注意の並びと LMT の切り替え
    const ranks = r.messages.map((m) => severityRank[m.severity] * 100 + Number(m.id.slice(1)));
    assert.deepEqual(ranks, ranks.slice().sort((a, b) => a - b), label);
    assert.equal(new Set(r.messages.map((m) => m.key)).size, r.messages.length, label);
    assert.equal(has(r, 'W9'), values.vessel === 'LMT', label);
    assert.equal(r.targets.mode, values.vessel === 'LMT' ? 'LM' : 'nonLM', label);
    assert.equal(r.products.length, 7, label);
    assert.equal(r.products.filter((p) => p.selected).length, r.product.kind === 'generic' ? 0 : 1, label);
    const row = r.products.find((p) => p.selected);
    if (row) {
      assert.equal(row.diameter, d.value, label);
      assert.equal(row.length, len.status === 'ok' ? len.value : null, label);
      assert.equal(row.limit, r.proposal.limit, label);
      assert.equal(row.ncCheck, r.nc.limitCheck, label);
    }
  }
});

// ======================================================================
// 2026-12-02 独立レビュー後に臨床仕様 14章へ追加した計算例 18〜21
// ======================================================================

test('計算例 18: 近位内腔面積 4.0、遠位 3.0 → 平均 RLA 3.50、相対 > 2.80、絶対値が平均 RLA を上回る注記', () => {
  const r = run({ 'prox.lumen.area': '4.0', 'dist.lumen.area': '3.0' });
  assert.equal(r.targets.primary.relative.text, '> 2.80 mm²');
  assert.equal(r.targets.primary.absolute.text, '> 5.5 mm²');
  assert.equal(r.targets.primary.absolute.aboveReference, '絶対値の基準（5.5 mm²）が平均 RLA（3.50 mm²）を上回ります');
});

test('計算例 19: 遠位の内腔は径・EEM は面積だけで内腔 > EEM → W11、等価円径で 2.75 mm、W12', () => {
  const r = run({ 'dist.lumen.min': '3.50', 'dist.lumen.max': '3.70', 'dist.eem.area': '7.0' });
  assert.equal(r.sites.dist.eem.meanDiameter, 2.99);
  assert.equal(one(r, 'W11').text, '遠位参照部: 内腔径が EEM 径より大きい値です（面積からの換算値を含む比較。入力を確認）');
  assert.equal(one(r, 'W11').site, 'dist');
  assert.equal(r.proposal.diameter.value, 2.75);
  assert.equal(r.proposal.diameter.text, '2.75 mm（遠位参照部の EEM の等価円径（面積から換算・要確認） 2.99 mm を切り下げ）');
  assert.equal(one(r, 'W12').text, 'ステント径の計算に、遠位参照部の EEM の等価円径（面積から換算）2.99 mm を使っています（要確認）。最小径・最大径を入力すると平均径で計算します');
  assert.ok(!has(r, 'E2'));
});

test('計算例 20: 内腔基準・近位内腔 6.20（NC リスト外）→ 照合値 6.20 > 拡張限界 5.75 で W6（近位参照部の文言）と I4', () => {
  const r = run({ 'prox.lumen.min': '5.90', 'prox.lumen.max': '6.50', 'dist.lumen.min': '3.40', 'dist.lumen.max': '3.60' },
    { productId: 'xience-skypoint', sizingRule: 'lumen' });
  assert.equal(r.proposal.diameter.value, 3.5);
  assert.equal(r.nc.prox.value, null);
  assert.equal(r.nc.checkValue, 6.2);
  assert.equal(r.nc.checkIsBasis, true);
  assert.equal(r.nc.limitCheck, 'exceed');
  assert.equal(r.nc.proxText, '近位参照部の内腔径 6.20 mm は NC バルーン径のリスト（最大 6.00 mm）を超えます');
  assert.equal(one(r, 'W6').text, '近位参照部の内腔径 6.20 mm が、XIENCE Skypoint 3.50 mm の拡張限界 5.75 mm（添付文書）を超えます');
  // 照合値は近位参照部の径そのもの（NC 目安ではない）なので、その旨の文言（臨床仕様 6章 I4、2026-12-02 2巡目）
  assert.equal(one(r, 'I4').text, '近位参照部の内腔径 6.20 mm は提案径 3.50 mm より大きい値です。中間〜近位は後拡張で合わせる考え方があります（参考）');
  // 製品別の候補でも同じ照合値で判定する（拡張限界が分かる製品は「超過」）
  r.products.filter((row) => row.limit !== null && row.diameter !== null).forEach((row) => assert.equal(row.ncCheck, row.limit < 6.2 ? 'exceed' : 'ok', row.id));
});

test('計算例 21: 内腔基準・遠位内腔 1.60（最小径未満）→ 2.25 mm、W8（最小径を提案）、W4 は出ない', () => {
  const r = run({ 'dist.lumen.min': '1.50', 'dist.lumen.max': '1.70' }, { sizingRule: 'lumen' });
  assert.equal(r.proposal.diameter.value, 2.25);
  assert.equal(one(r, 'W8').text, '遠位参照部の内腔径 1.60 mm がラインナップ（2.25〜4.00 mm）の範囲外です。最小径 2.25 mm を提案しています');
  assert.ok(!has(r, 'W4'));
});

test('EEM 基準で近位 EEM が NC リストの最大を超えると頭打ちを知らせ、近位参照部の径そのもので照合する', () => {
  const r = run({ 'prox.eem.min': '6.50', 'prox.eem.max': '6.70', 'dist.eem.min': '3.40', 'dist.eem.max': '3.60' }, { productId: 'ultimaster-nagomi' });
  assert.equal(r.nc.prox.value, 6);
  assert.equal(r.nc.prox.capped, true);
  assert.equal(r.nc.proxText, '近位部の目安は NC バルーン径のリストの最大 6.00 mm で頭打ちです（近位参照部の EEM 径 6.60 mm）');
  assert.equal(one(r, 'W6').text, '近位参照部の EEM 径 6.60 mm が、Ultimaster Nagomi 3.50 mm の拡張限界 6.25 mm（添付文書）を超えます');
  assert.equal(one(r, 'I4').text, '近位参照部の EEM 径 6.60 mm は提案径 3.50 mm より大きい値です。中間〜近位は後拡張で合わせる考え方があります（参考）');
});

test('1方向の径でステント径を決めたときは W12（1方向）と言い分けた説明文', () => {
  const r = run({ 'dist.eem.max': '3.60' });
  assert.equal(r.proposal.diameter.value, 3.5);
  assert.equal(r.proposal.diameter.text, '3.50 mm（遠位参照部の EEM 径（1方向） 3.60 mm を切り下げ）');
  assert.equal(one(r, 'W12').text, 'ステント径の計算に、遠位参照部の EEM 径を1方向（3.60 mm）だけ使っています。最小径・最大径の両方を入力すると平均径で計算します');
});

test('カスタム製品名に「（添付文書）」があっても、W6 は末尾の括弧書きだけを「（施設設定）」にする', () => {
  const custom = { id: 'custom', kind: 'custom', name: '当院（添付文書）DES', maker: null, sizes: [{ d: 3, lengths: [12, 18], limit: 3.5 }], confidence: '施設設定', confidenceNote: null, sources: [], notes: [] };
  const r = run(Object.assign({ 'prox.eem.min': '4.40', 'prox.eem.max': '4.60' }, DIST_EEM_320), { productId: 'custom', custom });
  assert.equal(one(r, 'W6').text, '近位部の後拡張の目安 4.50 mm が、当院（添付文書）DES 3.00 mm の拡張限界 3.50 mm（施設設定）を超えます');
});

test('径を提案できないとき（範囲外）は W12 を出さない（2026-12-02 2巡目）', () => {
  const r = run({ 'dist.eem.area': '3.0' });   // 等価円径 1.95 → 汎用の最小径 2.25 未満で提案なし
  assert.equal(r.proposal.diameter.value, null);
  assert.ok(has(r, 'W8'));
  assert.ok(!has(r, 'W12'));
});
