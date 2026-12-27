import { defineConfig } from 'vite'
import solid from '@solidjs/vite-plugin'
import { boa } from './boa-server.js'

export default defineConfig({
  plugins: [solid(), boa()],
})
