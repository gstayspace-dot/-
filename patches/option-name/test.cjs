// Checks auto-created option names: full-name labels are not prefixed with the representative title again.
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert/strict')
const source = process.argv[2]
const ts = require(path.join(source, 'node_modules/typescript'))
const code = ts.transpileModule(fs.readFileSync(path.join(source, 'lib/quick-options.ts'), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText
const mod = { exports: {} }
vm.runInNewContext(code, { module: mod, exports: mod.exports, Date, Number, Set, String })
const { quickOptionName: name } = mod.exports
// Short labels keep the representative name (existing behaviour).
assert.equal(name('보겐 도마', '화이트'), '보겐 도마 / 화이트')
assert.equal(name('보겐 도마 ', ' 블랙 매트 '), '보겐 도마 / 블랙 매트')
assert.equal(name('[네오플램] 틴트 밀폐용기', '올리브'), '[네오플램] 틴트 밀폐용기 / 올리브')
assert.equal(name('쉬젤 IH 팬', '28cm'), '쉬젤 IH 팬 / 28cm')
// Labels that are already full product names (the live cases).
assert.equal(name('쉬젤 올뉴 엘레강스 IH 팬_풀셋트 혼합', '쉬젤 올뉴 엘레강스 IH 궁중팬_28cm'), '쉬젤 올뉴 엘레강스 IH 궁중팬_28cm')
assert.equal(name('쉬젤 올뉴 엘레강스 IH 팬_풀셋트 혼합', '쉬젤 올뉴 엘레강스 IH 팬_6종 풀셋트 혼합'), '쉬젤 올뉴 엘레강스 IH 팬_6종 풀셋트 혼합')
assert.equal(name('[네오플램] 틴트 도자기 밀폐용기_혼합', '틴트 도자기 밀폐용기 1350ml_올리브'), '[네오플램] 틴트 도자기 밀폐용기 1350ml_올리브')
assert.equal(name('[네오플램] 틴트 도자기 밀폐용기_혼합', '[네오플램] 틴트 1000ml'), '[네오플램] 틴트 1000ml')
assert.equal(name('[네오플램] 틴트 도자기 밀폐용기_혼합', '[다른브랜드] 틴트 1000ml'), '[다른브랜드] 틴트 1000ml')
// A one-letter first word is too weak to count as the same product.
assert.equal(name('A 세트', 'A 단품'), 'A 세트 / A 단품')
assert.ok(name('가'.repeat(250), '나'.repeat(200)).length === 300)
console.log('option-name: naming checks passed')
