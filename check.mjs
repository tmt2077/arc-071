import fs from 'node:fs'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
const read=name=>JSON.parse(fs.readFileSync(name,'utf8'))
const groups=read('src/records.json'),tiles=read('src/levels.json')
const blocks=new Map()
for(const a of [...Object.values(groups).flat(),...Object.values(tiles).flatMap(v=>v.slice(1,3)).filter(Boolean)]){
 const [code,len,hash]=a
 assert.match(code,/^[rhm][0-9]{4}$/)
 if(blocks.has(code)){assert.deepEqual(blocks.get(code),a);continue}
 blocks.set(code,a)
 const bytes=fs.readFileSync('docs/data/'+code+'.bin')
 assert.equal(bytes.length,len,code)
 assert.ok(createHash('sha256').update(bytes).digest('hex').startsWith(hash),code)
}
assert.equal(fs.readdirSync('docs/data').length,blocks.size)
const home=fs.readFileSync('docs/index.html','utf8')
assert.ok(home.includes('id="begin"')&&home.includes('webgl2'))
assert.ok(!home.includes('/*APP*/')&&!home.includes('window.review')&&!home.includes('/*STYLE*/'))
assert.ok(!/#[a-zA-Z0-9_-]{43}(?:["'<>]|\s)/.test(home))
assert.ok(fs.existsSync('docs/.nojekyll'))
console.log(blocks.size,'files verified')
