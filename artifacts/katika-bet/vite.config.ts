import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig, type PluginOption } from 'vite';

const __filename = fileURLToPath(import.meta.url);
const __dirname = typeof import.meta.dirname !== 'undefined' ? import.meta.dirname : path.dirname(__filename);

const SAFE_WINDOW_TOP =
  '(function(){try{var t=window.top;if(!t)return undefined;void t.ethereum;return t;}catch(e){return undefined;}})()';

const WALLET_SDK_PATH_RE = /(@base-org[\\/+]account|@coinbase[\\/+]wallet-sdk)/;

function patchWalletSdkWindowTop(code: string): string {
  return code.replace(/\bwindow\.top\b/g, SAFE_WINDOW_TOP);
}

function safeIframeWalletSdkPlugin(): PluginOption {
  return {
    name: 'safe-iframe-wallet-sdk',
    transform(code, id) {
      if (WALLET_SDK_PATH_RE.test(id) && code.includes('window.top')) {
        return {
          code: patchWalletSdkWindowTop(code),
          map: null,
        };
      }
      return null;
    },
  };
}

function disableHmrClientWebSocketPlugin(): PluginOption {
  let hmrDisabled = false;
  return {
    name: 'disable-hmr-client-ws',
    apply: 'serve',
    configResolved(config) {
      hmrDisabled = config.server.hmr === false;
    },
    transform(code, id) {
      if (!hmrDisabled) return null;
      if (id.includes('/vite/dist/client/client.') && code.includes('transport.connect(createHMRHandler(handleMessage))')) {
        return {
          code: code.replace('transport.connect(createHMRHandler(handleMessage))', 'void 0'),
          map: null,
        };
      }
      return null;
    },
  };
}

const rawPort = process.env.PORT ?? '5173';
const port = Number(rawPort);

if (Number.isNaN(port) || port <= 0) {
  throw new Error(`Invalid PORT value: "${rawPort}"`);
}

const basePath = (process.env.BASE_PATH || '/').trim() || '/';

const privyAppId = (
  process.env.PRIVY_APP_ID ||
  process.env.VITE_PRIVY_APP_ID ||
  'cmske7xuh00750djms91aexl3'
).trim();

const apiProxyTarget = process.env.API_PROXY_TARGET ?? 'http://127.0.0.1:5000';

export default defineConfig({
  base: basePath,
  define: {
    'import.meta.env.VITE_PRIVY_APP_ID': JSON.stringify(privyAppId),
  },
  plugins: [react(), tailwindcss(), safeIframeWalletSdkPlugin(), disableHmrClientWebSocketPlugin()],
  optimizeDeps: {
    include: [
      'react',
      'react-dom',
      'wouter',
      'lucide-react',
    ],
    esbuildOptions: {
      plugins: [
        {
          name: 'safe-iframe-wallet-sdk-esbuild',
          setup(build) {
            build.onLoad({ filter: /(@base-org[\\/+]account|@coinbase[\\/+]wallet-sdk).*\.[cm]?js$/ }, async (args) => {
              const code = await fs.promises.readFile(args.path, 'utf8');
              if (!code.includes('window.top')) return undefined;
              return {
                contents: patchWalletSdkWindowTop(code),
                loader: 'js',
              };
            });
          },
        },
      ],
    },
  },
  resolve: {
    alias: {
      '@': path.resolve(__dirname, 'src'),
      'cross-fetch': path.resolve(__dirname, 'src/lib/cross-fetch.ts'),
      '@assets': path.resolve(
        __dirname,
        '..',
        '..',
        'attached_assets',
      ),
    },
    dedupe: ['react', 'react-dom'],
  },
  root: path.resolve(__dirname),
  build: {
    outDir: path.resolve(__dirname, 'dist/public'),
    emptyOutDir: true,
    target: 'es2020',
    cssCodeSplit: true,
    sourcemap: false,
    chunkSizeWarningLimit: 900,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes('node_modules')) return;
          if (id.includes('@privy-io') || id.includes('@walletconnect') || id.includes('@coinbase') || id.includes('@base-org')) {
            return 'wallet-vendor';
          }
          if (id.includes('@solana') || id.includes('@noble') || id.includes('bs58')) {
            return 'solana-vendor';
          }
          if (id.includes('three') || id.includes('@react-three')) {
            return 'three-vendor';
          }
          if (id.includes('react-dom') || id.includes('/react/') || id.includes('scheduler')) {
            return 'react-vendor';
          }
          if (id.includes('@tanstack') || id.includes('wouter') || id.includes('lucide-react')) {
            return 'ui-vendor';
          }
          return 'vendor';
        },
      },
    },
  },
  server: {
    port,
    strictPort: true,
    host: '0.0.0.0',
    allowedHosts: true,
    fs: {
      strict: true,
    },
    proxy: {
      '/api': {
        target: apiProxyTarget,
        changeOrigin: true,
      },
    },
  },
  preview: {
    port,
    host: '0.0.0.0',
    allowedHosts: true,
  },
});
