import { createJellicoServer } from './app.js';
import { loadLocalDotEnv, loadServerConfig } from './env.js';
import { GeminiInteractionsTransport } from './geminiClient.js';

loadLocalDotEnv();
const config = loadServerConfig();

const transport = config.apiKey
  ? new GeminiInteractionsTransport({
      apiKey: config.apiKey,
      model: config.model,
    })
  : null;

const server = createJellicoServer({ config, transport });

server.listen(config.port, '127.0.0.1', () => {
  const status = config.apiKey ? 'configured' : 'missing GEMINI_API_KEY (setup required)';
  console.log(
    `[jellico-api] listening on http://127.0.0.1:${config.port} | model=${config.model} | status=${status} | static=${config.serveStatic}`
  );
});

const shutdown = (): void => {
  server.close(() => {
    process.exit(0);
  });
};

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
