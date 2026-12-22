// Auto-created 추가 구성 products are named "브랜드 + 정한 이름"; options keep the option-name rules.
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert/strict')
const source = process.argv[2]
const ts = require(path.join(source, 'node_modules/typescript'))
const code = ts.transpileModule(fs.readFileSync(path.join(source, 'lib/quick-options.ts'), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText
const mod = { exports: {} }
vm.runInNewContext(code, { module: mod, exports: mod.exports, Date, Number, Set, String })
const { quickAddonName: addon, quickOptionName: option } = mod.exports
const party = '실버스타 316 OOH 통오중 무연마제 스텐찜솥 찜냄비 파티웍 세트'
assert.equal(addon(party, '내열글라스 돔 커버_30cm', '실버스타'), '실버스타 내열글라스 돔 커버_30cm', 'the owner screenshot case')
assert.equal(addon(party, ' 실버스타 돔 커버 ', '실버스타'), '실버스타 돔 커버', 'brand already there: not repeated')
assert.equal(addon('[네오플램] 피카 사각 전골 인덕션 세트', '사각 그릴팬 28cm', '네오플램'), '[네오플램] 사각 그릴팬 28cm', '[tag] style kept')
assert.equal(addon('[네오플램] 피카 세트', '[네오플램] 피카 28cm IH 사각 그릴팬', '네오플램'), '[네오플램] 피카 28cm IH 사각 그릴팬')
assert.equal(addon('[네오플램] 피카 세트', '네오플램 그릴팬', '네오플램'), '네오플램 그릴팬')
assert.equal(addon('[네오플램] 피카 세트', '[다른브랜드] 컵', '네오플램'), '[다른브랜드] 컵')
assert.equal(addon('이름만 있는 세트', '뚜껑', ''), '이름만 있는 세트'.length && '뚜껑', 'no brand: the name alone')
assert.ok(addon(party, '가'.repeat(400), '실버스타').length === 300)
assert.equal(option('보겐 도마', '화이트'), '보겐 도마 / 화이트', 'options unchanged')
const route = fs.readFileSync(path.join(source, 'app/api/products/[id]/quick-options/route.ts'), 'utf8')
assert.equal((route.match(/row\.kind === 'addons' \? quickAddonName\(representative\.name, row\.label, representative\.brand\) : quickOptionName\(representative\.name, row\.label\)/g) || []).length, 2, 'new add-ons and re-saved add-ons both use the add-on name')
console.log('addon-name checks passed')
