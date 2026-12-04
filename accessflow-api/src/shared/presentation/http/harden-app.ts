import type { INestApplication } from '@nestjs/common';
import helmet from 'helmet';
import type { EnvService } from '@/config/env.service';
import { setupSwagger } from './swagger';

/**
 * Endurecimento HTTP, para o main.ts e para os testes:
 * - helmet. Em produção, com os padrões (a API só serve JSON). Fora dela, sem
 *   Content-Security-Policy, para o Swagger UI (/docs) e a página do Apollo,
 *   que usam scripts inline e CDN, continuarem abrindo;
 * - Swagger (só fora de produção, ver setupSwagger);
 * - CORS: não é habilitado em nenhum ambiente. O web chama a API só pelo
 *   servidor (BFF), então nenhuma origem de navegador precisa de acesso.
 * Trust proxy: a API não usa o IP do cliente em lugar nenhum (auditoria,
 * security_events e limites de taxa não o gravam), então não é configurado.
 */
export function hardenApp(app: INestApplication, env: EnvService): void {
  app.use(
    helmet(env.isProduction() ? undefined : { contentSecurityPolicy: false }),
  );
  setupSwagger(app, env);
}
