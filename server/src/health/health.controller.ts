import { Controller, Get } from '@nestjs/common';
import { InjectConnection } from '@nestjs/mongoose';
import { Connection } from 'mongoose';

// Forge Echo (the soundboard) reads slides and presentation state. Bump this number whenever
// the shape of dm-library/slides or settings/presentation changes, so Forge Echo can warn.
export const FORGE_ECHO_CONTRACT_VERSION = 1;

@Controller('api/health')
export class HealthController {
  constructor(@InjectConnection() private readonly connection: Connection) {}

  @Get()
  status(): {
    contracts: { forgeEcho: number };
    database: 'connected' | 'disconnected';
    status: 'ok' | 'degraded';
  } {
    const connected = this.connection.readyState === 1;
    return {
      contracts: { forgeEcho: FORGE_ECHO_CONTRACT_VERSION },
      database: connected ? 'connected' : 'disconnected',
      status: connected ? 'ok' : 'degraded',
    };
  }
}
