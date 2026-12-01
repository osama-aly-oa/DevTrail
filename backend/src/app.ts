import express from 'express';
import { createAuthRouter } from './auth/controller.ts';
import { createSessionInfrastructure } from './auth/session.ts';
import type { Config } from './config.ts';
import type { Database } from './database.ts';
import { createDomainRouter } from './domain/controllers.ts';
import { createIntegrationRouter } from './integrations/controllers.ts';
import { errorHandler, notFound } from './middleware/error-handler.ts';
import { createGithubClient } from './integrations/github-api.ts';
import { createGithubContext } from './integrations/github-context.ts';
import { createOpenAi } from './integrations/openai.ts';
import { createAi } from './domain/ai.ts';

export function createApp(config: Config, database: Database) {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', config.trustedProxies.length ? config.trustedProxies : false);
  const sessions = createSessionInfrastructure(config, database);
  const github = createGithubClient(config.githubToken, fetch, config.githubBranchWriteToken);
  const githubContext = createGithubContext(database, github, config.sessionSecret);
  const ai = createAi(database, github, githubContext, createOpenAi(config.openAiKey, config.openAiModel), config.sessionSecret);

  app.get('/api/v1/health', (_request, response) => {
    response.status(200).json({ status: 'ok' });
  });
  app.use('/api/v1/auth', createAuthRouter(config, database, sessions));
  app.use('/api/v1', createDomainRouter(config, database, sessions, githubContext, ai));
  app.use('/api/v1', createIntegrationRouter(config, database, sessions, github, githubContext, ai));
  app.use(notFound);
  app.use(errorHandler);

  return { app, close: () => sessions.store.close() };
}
