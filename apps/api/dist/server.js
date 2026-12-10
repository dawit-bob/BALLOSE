import { buildApp } from './app.js';
import { config } from './config.js';
import { migrate } from './db/migrate.js';
import { startScheduler } from './jobs/scheduler.js';
const app = await buildApp();
if (process.env.AUTO_MIGRATE !== 'false')
    await migrate(false);
startScheduler(app.log);
await app.listen({ port: config.port, host: config.host });
for (const sig of ['SIGINT', 'SIGTERM']) {
    process.on(sig, async () => {
        app.log.info(`${sig} received, shutting down`);
        await app.close();
        process.exit(0);
    });
}
//# sourceMappingURL=server.js.map