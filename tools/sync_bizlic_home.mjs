// shared/bizlic-home 의 도구와 약속 문서를 bizlic-home 스킬 다섯 개에 복사한다.
// ai-connect 스킬에는 키를 받는 도구(bh.mjs) 하나만 복사한다.
//
//   node tools/sync_bizlic_home.mjs          복사
//   node tools/sync_bizlic_home.mjs --check  복사본이 원본과 같은지만 본다 (다르면 1로 끝남)
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync, rmSync, statSync } from 'node:fs'
import { dirname, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const SRC = join(ROOT, 'shared', 'bizlic-home')
const PLUGINS = ['bizlic-home-front', 'bizlic-home-admin', 'bizlic-home-check', 'bizlic-home-writer', 'bizlic-home-image']
const DIRS = ['scripts', 'references']
const ONLY = { 'ai-connect': ['bh.mjs'] }
const check = process.argv.includes('--check')

const filesOf = (dir) => (existsSync(dir) ? readdirSync(dir).filter((n) => statSync(join(dir, n)).isFile()).sort() : [])
const same = (a, b) => existsSync(b) && readFileSync(a).equals(readFileSync(b))

let bad = 0
for (const plugin of [...PLUGINS, ...Object.keys(ONLY)]) {
  for (const d of DIRS) {
    const from = join(SRC, d)
    const to = join(ROOT, 'plugins', plugin, 'skills', 'setup', d)
    const names = filesOf(from).filter((n) => !ONLY[plugin] || ONLY[plugin].includes(n))
    for (const name of names) {
      const src = join(from, name)
      const dst = join(to, name)
      const ok = same(src, dst)
      if (check) {
        if (!ok) {
          bad += 1
          console.log(`다름: ${relative(ROOT, dst)}`)
        }
      } else if (!ok) {
        mkdirSync(to, { recursive: true })
        writeFileSync(dst, readFileSync(src))
        console.log(`복사함: ${relative(ROOT, dst)}`)
      }
    }
    // 원본에서 없앤 파일이 사본에 남아 있으면 알린다(복사할 때는 지운다).
    for (const name of filesOf(to)) {
      if (names.includes(name)) continue
      if (check) {
        bad += 1
        console.log(`원본에 없음: ${relative(ROOT, join(to, name))}`)
      } else {
        rmSync(join(to, name))
        console.log(`지움: ${relative(ROOT, join(to, name))}`)
      }
    }
  }
}
if (check) console.log(bad ? `다른 파일 ${bad}개` : '모두 같음')
process.exit(bad ? 1 : 0)
