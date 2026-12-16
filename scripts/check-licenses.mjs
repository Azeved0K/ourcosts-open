// Confere a licença de cada pacote instalado: só licenças permissivas passam; copyleft ou licença desconhecida falha o CI.
// Uso: node scripts/check-licenses.mjs <pasta com node_modules> [outras pastas...]
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

const ALLOWED = new Set([
  'MIT',
  'MIT-0',
  'ISC',
  'BSD-2-Clause',
  'BSD-3-Clause',
  '0BSD',
  'Apache-2.0',
  'BlueOak-1.0.0',
  'CC0-1.0',
  'CC-BY-4.0',
  'Python-2.0',
  'Unlicense',
])

// exceções revisadas, com o motivo; o nome vale também para as variantes por plataforma (ex.: lightningcss-win32-x64-msvc)
const EXCEPTIONS = new Map([['lightningcss', 'MPL-2.0, ferramenta do Vite que só roda no build e não vai para o app publicado']])

const exceptionFor = (name) => [...EXCEPTIONS.keys()].find((base) => name === base || name.startsWith(`${base}-`))

/** Lê o campo license (texto SPDX, objeto antigo ou lista) e devolve as licenças citadas. */
function licensesOf(pkg) {
  const raw = pkg.license ?? pkg.licenses
  if (typeof raw === 'string') return raw
  if (Array.isArray(raw)) return raw.map((l) => (typeof l === 'string' ? l : l.type)).join(' OR ')
  if (raw && typeof raw === 'object') return raw.type
  return null
}

/** Uma expressão "A OR B" passa se alguma opção é permitida; "A AND B" exige todas. */
function isAllowed(expression) {
  const clean = expression.replace(/[()]/g, '').trim()
  if (clean.includes(' OR ')) return clean.split(' OR ').some((part) => isAllowed(part))
  if (clean.includes(' AND ')) return clean.split(' AND ').every((part) => isAllowed(part))
  return ALLOWED.has(clean)
}

function* packagesIn(nodeModules) {
  if (!existsSync(nodeModules)) return
  for (const entry of readdirSync(nodeModules)) {
    if (entry.startsWith('.')) continue
    const dir = join(nodeModules, entry)
    if (entry.startsWith('@')) {
      for (const scoped of readdirSync(dir)) yield* packageAt(join(dir, scoped))
    } else yield* packageAt(dir)
  }
}

function* packageAt(dir) {
  const manifest = join(dir, 'package.json')
  if (existsSync(manifest)) yield JSON.parse(readFileSync(manifest, 'utf8'))
  yield* packagesIn(join(dir, 'node_modules'))
}

const roots = process.argv.slice(2)
if (roots.length === 0) roots.push('.')
const problems = []
let checked = 0
for (const root of roots) {
  for (const pkg of packagesIn(join(root, 'node_modules'))) {
    if (!pkg.name) continue
    checked++
    if (exceptionFor(pkg.name)) continue
    const license = licensesOf(pkg)
    if (!license || !isAllowed(license)) problems.push(`${root}: ${pkg.name}@${pkg.version} (${license ?? 'sem licença'})`)
  }
}

if (problems.length > 0) {
  console.error(`Licença fora da lista permitida em ${problems.length} pacote(s):`)
  for (const line of new Set(problems)) console.error(`- ${line}`)
  process.exit(1)
}
console.log(`${checked} pacotes conferidos, todos com licença permitida.`)
