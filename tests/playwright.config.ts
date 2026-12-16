import { defineConfig, devices } from '@playwright/test'

// Roda contra o modo demonstração (sem Supabase): dados de exemplo fixos, sem login.
export default defineConfig({
  testDir: 'e2e',
  timeout: 30_000,
  use: {
    baseURL: 'http://localhost:5190',
    locale: 'pt-BR',
    screenshot: 'only-on-failure',
  },
  reporter: [['list'], ['html', { open: 'never', outputFolder: '../playwright-report' }]],
  outputDir: '../test-results',
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 1000 } } },
    { name: 'celular', use: { ...devices['Pixel 7'] } },
  ],
  webServer: [
    {
      command: 'npx vite --mode e2e --port 5190 --strictPort',
      cwd: '../frontend',
      url: 'http://localhost:5190',
      reuseExistingServer: false,
      env: {
        VITE_SUPABASE_URL: '',
        VITE_SITE_URL: 'http://localhost:5190',
        VITE_SUPABASE_ANON_KEY: '',
        SUPABASE_URL: '',
        SUPABASE_ANON_KEY: '',
        NVIDIA_API_KEY: 'chave-de-teste',
        GROQ_API_KEY: 'chave-de-teste',
        PLUGGY_CLIENT_ID: '',
        PLUGGY_CLIENT_SECRET: '',
        PLUGGY_ITEM_IDS: '',
      },
    },
    // modo com backend: o app fala com /api (respostas simuladas em cada teste) e a sessão de login vem pronta do teste
    {
      command: 'npx vite --mode e2e --port 5191 --strictPort',
      cwd: '../frontend',
      url: 'http://localhost:5191',
      reuseExistingServer: false,
      env: {
        VITE_SUPABASE_URL: 'https://exemplo.supabase.co',
        VITE_SITE_URL: 'http://localhost:5191',
        VITE_SUPABASE_ANON_KEY: 'chave-de-teste',
        VITE_USE_REMOTE_DB: 'true',
      },
    },
  ],
})
