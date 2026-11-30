import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it, vi } from 'vitest';
import { BattleRoomStateService } from '../battle-room-state.service';
import { BattleApiService } from './battle-api.service';
import { LoggerService } from '../../logger/logger.service';

describe('BattleApiService', () => {
  it('sends a room patch on subscription', () => {
    // Arrange
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        BattleApiService,
        { provide: BattleRoomStateService, useValue: { roomPath: 'rooms/main-room' } },
      ],
    });
    const service = TestBed.inject(BattleApiService);
    const http = TestBed.inject(HttpTestingController);
    const update = { 'combatants/enemy-1/currentHp': 4 };
    const result = service.update(update);
    http.expectNone('/api/data');

    // Act
    result.subscribe();

    // Assert
    const request = http.expectOne('/api/data');
    expect(request.request.method).toBe('PATCH');
    expect(request.request.body).toEqual({ path: 'rooms/main-room', data: update });
    request.flush({ success: true });
    http.verify();
  });

  it('logs an HTTP error and passes it to the subscriber', () => {
    // Arrange
    const error = vi.fn();
    const logger = { error: vi.fn() };
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        BattleApiService,
        { provide: BattleRoomStateService, useValue: { roomPath: 'rooms/main-room' } },
        { provide: LoggerService, useValue: logger },
      ],
    });
    const service = TestBed.inject(BattleApiService);
    const http = TestBed.inject(HttpTestingController);

    // Act
    service.update({ currentRound: 2 }).subscribe({ error });
    const request = http.expectOne('/api/data');
    request.flush('failed', { status: 500, statusText: 'Server Error' });

    // Assert
    expect(logger.error).toHaveBeenCalledWith('BattleApiService.update', expect.anything());
    expect(error).toHaveBeenCalledWith(expect.objectContaining({ status: 500 }));
    http.verify();
  });
});
