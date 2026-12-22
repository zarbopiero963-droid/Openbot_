import { defineConfig } from 'vitest/config'
import { resolve } from 'path'

export default defineConfig({
  test: {
    globals: true,
    environment: 'node',
    setupFiles: ['tests/setup.ts']
  },
  resolve: {
    alias: {
      '@config': resolve('src/config'),
      '@bolt-types': resolve('src/types'),
      '@logging': resolve('src/logging'),
      '@secrets': resolve('src/secrets'),
      '@storage': resolve('src/storage'),
      '@auth': resolve('src/auth'),
      '@browser': resolve('src/browser'),
      '@betfair': resolve('src/betfair'),
      '@futodds': resolve('src/futodds'),
      '@strategies': resolve('src/strategies'),
      '@execution': resolve('src/execution'),
      '@api': resolve('src/api'),
      '@tips': resolve('src/tips'),
      '@magicmarkets': resolve('src/magicmarkets'),
      '@betdex': resolve('src/betdex'),
      '@fourcasters': resolve('src/fourcasters'),
      '@telegram': resolve('src/telegram')
    }
  }
})
