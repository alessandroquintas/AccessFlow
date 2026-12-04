import './config/boot-env';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { EnvService } from './config/env.service';
import { JsonConsoleLogger } from './shared/infrastructure/logging/json-console-logger';
import { hardenApp } from './shared/presentation/http/harden-app';

async function bootstrap() {
  // Os logs do boot ficam em buffer até sabermos se é produção (JSON) ou não.
  const app = await NestFactory.create(AppModule, { bufferLogs: true });
  const env = app.get(EnvService);
  if (env.isProduction()) app.useLogger(new JsonConsoleLogger());

  // SIGTERM (ECS) e SIGINT: o readiness passa a 503, espera a drenagem
  // (SHUTDOWN_DRAIN_SECONDS), o servidor para de aceitar conexões e espera as
  // requisições em andamento, e só então o Prisma desconecta. A ordem está
  // nos hooks de ShutdownState e PrismaService.
  app.enableShutdownHooks();

  hardenApp(app, env);

  await app.listen(env.get('PORT'));
}
void bootstrap();
