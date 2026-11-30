
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import basicSsl from '@vitejs/plugin-basic-ssl';

// npm run dev       -> http://localhost:5173
// npm run dev:https -> https://<your-ip>:5173

const SERVER_ENV = [
  'OLLAMA_URL',
  'OLLAMA_MODEL',
  'LLM_BASE_URL',
  'LLM_API_KEY',
  'LLM_MODEL',
  'POLLINATIONS_MODEL',
  'OVH_BASE_URL',
  'OVH_MODEL',
  'LANGUAGETOOL_URL',
  'AI_ALLOWED_ORIGINS',
  'AI_RATE_LIMIT_PER_MIN',
  'TTS_ALLOWED_ORIGINS',
  'TTS_RATE_LIMIT_PER_MIN',
  'TRANSLATE_RATE_LIMIT_PER_MIN',
];

const API_ROUTES = [
  {
    path: '/api/chat',
    file: '../backend/api/chat.js',
    preview: () => import('./backend/api/chat.js'),
  },
  {
    path: '/api/translate',
    file: '../backend/api/translate.js',
    preview: () => import('./backend/api/translate.js'),
  },
  {
    path: '/api/meaning',
    file: '../backend/api/meaning.js',
    preview: () => import('./backend/api/meaning.js'),
  },
  {
    path: '/api/tts',
    file: '../backend/api/tts.js',
    preview: () => import('./backend/api/tts.js'),
  },
  {
    path: '/api/health',
    file: '../backend/api/health.js',
    preview: () => import('./backend/api/health.js'),
  },
];

function apiDevProxy(env) {
  for (const key of SERVER_ENV) {
    if (env[key] && !process.env[key]) {
      process.env[key] = env[key];
    }
  }

  const mount = (server, load) => {
    for (const route of API_ROUTES) {
      server.middlewares.use(route.path, async (req, res) => {
        try {
          const mod = await load(route);
          await mod.default(req, res);
        } catch (err) {
          console.error(
            `[${route.path} dev proxy]`,
            err?.message || err
          );

          if (!res.headersSent) {
            res.statusCode = 500;
            res.setHeader('Content-Type', 'application/json');
          }

          res.end(
            JSON.stringify({
              error: {
                code: 'upstream',
                message: 'The local backend crashed. See the terminal.',
              },
            })
          );
        }
      });
    }
  };

  return {
    name: 'api-dev-proxy',

    configureServer(server) {
      mount(server, (route) =>
        server.ssrLoadModule(route.file)
      );
    },

    configurePreviewServer(server) {
      mount(server, (route) => route.preview());
    },
  };
}

export default defineConfig(({ mode }) => ({
  // React frontend directory
  root: 'frontend',

  // Render production domain root
  base: '/',

  build: {
    outDir: '../dist',
    emptyOutDir: true,
  },

  plugins: [
    react(),

    apiDevProxy(
      loadEnv(mode, process.cwd(), '')
    ),

    ...(mode === 'https' ? [basicSsl()] : []),
  ],

  server: {
    host: true,
  },
}));

