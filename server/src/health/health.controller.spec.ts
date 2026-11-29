import { describe, expect, it } from 'vitest';
import { FORGE_ECHO_CONTRACT_VERSION, HealthController } from './health.controller';

const controllerWith = (readyState: number): HealthController =>
  new HealthController({ readyState } as never);

describe('HealthController', () => {
  it('reports ok when the database is connected', () => {
    // Arrange
    const controller = controllerWith(1);

    // Act
    const status = controller.status();

    // Assert
    expect(status).toMatchObject({ status: 'ok', database: 'connected' });
  });

  it('reports degraded when the database is not connected', () => {
    // Arrange
    const controller = controllerWith(0);

    // Act
    const status = controller.status();

    // Assert
    expect(status).toMatchObject({ status: 'degraded', database: 'disconnected' });
  });

  it('declares the Forge Echo contract version', () => {
    // Arrange
    const controller = controllerWith(1);

    // Act
    const status = controller.status();

    // Assert
    expect(status.contracts).toEqual({ forgeEcho: FORGE_ECHO_CONTRACT_VERSION });
    expect(FORGE_ECHO_CONTRACT_VERSION).toBe(1);
  });
});
