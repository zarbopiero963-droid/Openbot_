import { resolve } from 'path'
import { defineConfig, externalizeDepsPlugin } from 'electron-vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  main: {
    plugins: [externalizeDepsPlugin()],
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
  },
  preload: {
    plugins: [externalizeDepsPlugin()],
    resolve: {
      alias: {
        '@bolt-types': resolve('src/types')
      }
    }
  },
  renderer: {
    root: 'src/ui',
    build: {
      rollupOptions: {
        input: resolve('src/ui/index.html')
      }
    },
    resolve: {
      alias: {
        '@ui': resolve('src/ui'),
        '@bolt-types': resolve('src/types'),
        '@betfair': resolve('src/betfair'),
        '@strategies': resolve('src/strategies'),
        '@magicmarkets': resolve('src/magicmarkets'),
        '@betdex': resolve('src/betdex'),
        '@fourcasters': resolve('src/fourcasters'),
        '@telegram': resolve('src/telegram')
      }
    },
    plugins: [react()]
  }
})
