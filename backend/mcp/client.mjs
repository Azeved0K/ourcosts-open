// Login do MCP: cliente Supabase só para a sessão (os dados passam pela API); sessão salva só para este usuário.
import { createClient } from '@supabase/supabase-js'
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const CONFIG_DIR = join(process.env.XDG_CONFIG_HOME ?? join(homedir(), '.config'), 'ourcosts')
const SESSION_FILE = join(CONFIG_DIR, 'session.json')

function readEnv() {
  const file = join(here, '..', '.env')
  const env = {}
  if (existsSync(file)) {
    for (const line of readFileSync(file, 'utf8').split('\n')) {
      const m = line.match(/^\s*([A-Z_]+)\s*=\s*(.*)\s*$/)
      if (m) env[m[1]] = m[2]
    }
  }
  const url = process.env.SUPABASE_URL ?? env.SUPABASE_URL ?? process.env.VITE_SUPABASE_URL ?? env.VITE_SUPABASE_URL
  const key = process.env.SUPABASE_ANON_KEY ?? env.SUPABASE_ANON_KEY ?? process.env.VITE_SUPABASE_ANON_KEY ?? env.VITE_SUPABASE_ANON_KEY
  if (!url || !key) throw new Error(`SUPABASE_URL e SUPABASE_ANON_KEY não encontrados em ${file}`)
  return { url, key, apiUrl: process.env.OURCOSTS_API_URL ?? env.OURCOSTS_API_URL }
}

/** Endereço do OurCosts publicado (ou do npm run dev), sem barra no final. */
export function apiUrl() {
  const { apiUrl: value } = readEnv()
  if (!value) throw new Error('OURCOSTS_API_URL não encontrado em backend/.env (ex.: https://seu-app.vercel.app).')
  return value.replace(/\/+$/, '')
}

// Armazena a sessão (e o verificador PKCE do login) num arquivo com permissão 600.
const fileStorage = {
  read() {
    try {
      return JSON.parse(readFileSync(SESSION_FILE, 'utf8'))
    } catch {
      return {}
    }
  },
  write(data) {
    mkdirSync(CONFIG_DIR, { recursive: true, mode: 0o700 })
    writeFileSync(SESSION_FILE, JSON.stringify(data), { mode: 0o600 })
    chmodSync(SESSION_FILE, 0o600)
  },
  getItem(key) {
    return this.read()[key] ?? null
  },
  setItem(key, value) {
    this.write({ ...this.read(), [key]: value })
  },
  removeItem(key) {
    const data = this.read()
    delete data[key]
    this.write(data)
  },
}

export const LOGIN_PORT = 54329
export const LOGIN_REDIRECT = `http://127.0.0.1:${LOGIN_PORT}/callback`

export function makeClient() {
  const { url, key } = readEnv()
  return createClient(url, key, {
    auth: { storage: fileStorage, persistSession: true, autoRefreshToken: true, detectSessionInUrl: false, flowType: 'pkce' },
  })
}

export { SESSION_FILE }
