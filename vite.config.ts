import fs from 'node:fs';
import path from 'node:path';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

function loadDotEnvIfPresent(): void {
  const envPath = path.resolve(process.cwd(), '.env');
  if (!fs.existsSync(envPath)) return;
  try {
    const content = fs.readFileSync(envPath, 'utf8');
    for (const rawLine of content.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith('#')) continue;
      const eqIdx = line.indexOf('=');
      if (eqIdx === -1) continue;
      const key = line.slice(0, eqIdx).trim();
      const val = line.slice(eqIdx + 1).trim().replace(/^["']|["']$/g, '');
      if (key && !(key in process.env)) {
        process.env[key] = val;
      }
    }
  } catch {
    // Ignore unreadable .env
  }
}

function readJsonBody(req: IncomingMessage): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on('data', (chunk: Buffer) => chunks.push(chunk));
    req.on('end', () => {
      const text = Buffer.concat(chunks).toString('utf8');
      if (!text.trim()) {
        resolve({});
        return;
      }
      try {
        resolve(JSON.parse(text));
      } catch (err) {
        reject(err);
      }
    });
    req.on('error', reject);
  });
}

function vercelApiDevPlugin(): Plugin {
  return {
    name: 'vercel-api-dev-middleware',
    configureServer(server) {
      loadDotEnvIfPresent();
      server.middlewares.use(async (req: IncomingMessage, res: ServerResponse, next) => {
        const fullUrl = req.url || '/';
        const parsedUrl = new URL(fullUrl, 'http://localhost');
        const url = parsedUrl.pathname;
        if (!url.startsWith('/api/')) {
          next();
          return;
        }

        const routeName = url.replace(/^\/api\//, '').replace(/\/+$/, '');
        if (!['health', 'providers', 'repair', 'auth', 'sessions'].includes(routeName)) {
          res.statusCode = 404;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ error: `Unknown API route: ${url}` }));
          return;
        }

        const queryObj: Record<string, string> = {};
        parsedUrl.searchParams.forEach((v, k) => {
          queryObj[k] = v;
        });

        try {
          const mod = await server.ssrLoadModule(`/api/${routeName}.ts`);
          const handler = mod.default;

          let parsedBody: unknown = undefined;
          if (req.method === 'POST' || req.method === 'PUT' || req.method === 'PATCH') {
            try {
              parsedBody = await readJsonBody(req);
            } catch {
              res.statusCode = 400;
              res.setHeader('Content-Type', 'application/json');
              res.end(JSON.stringify({ error: 'Malformed JSON body.', code: 'INVALID_REQUEST' }));
              return;
            }
          }

          const vercelReq = Object.assign(req, {
            body: parsedBody,
            query: queryObj,
            cookies: {},
          });

          let statusCode = 200;
          const vercelRes = {
            status(code: number) {
              statusCode = code;
              res.statusCode = code;
              return vercelRes;
            },
            setHeader(name: string, value: string | string[]) {
              res.setHeader(name, value);
              return vercelRes;
            },
            json(payload: unknown) {
              res.statusCode = statusCode;
              res.setHeader('Content-Type', 'application/json');
              res.end(JSON.stringify(payload));
              return vercelRes;
            },
            send(payload: unknown) {
              res.statusCode = statusCode;
              res.end(typeof payload === 'string' ? payload : JSON.stringify(payload));
              return vercelRes;
            },
          };

          await handler(vercelReq, vercelRes);
        } catch (err) {
          res.statusCode = 500;
          res.setHeader('Content-Type', 'application/json');
          res.end(
            JSON.stringify({
              error: err instanceof Error ? err.message : 'Dev API middleware error',
              code: 'PROVIDER_UNAVAILABLE',
            })
          );
        }
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), vercelApiDevPlugin()],
  build: {
    chunkSizeWarningLimit: 1200,
  },
});
