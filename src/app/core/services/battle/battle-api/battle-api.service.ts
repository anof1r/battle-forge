import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, catchError, map, throwError } from 'rxjs';
import { REALTIME_DATA_ENDPOINT } from '../../../constants/realtime-data.constants';
import { LoggerService } from '../../logger/logger.service';
import { BattleRoomStateService } from '../battle-room-state.service';

@Injectable({ providedIn: 'root' })
export class BattleApiService {
  private readonly http = inject(HttpClient);
  private readonly logger = inject(LoggerService);
  private readonly roomPath = inject(BattleRoomStateService).roomPath;

  update(updates: Record<string, unknown>): Observable<void> {
    return this.http.patch<void>(REALTIME_DATA_ENDPOINT, {
      path: this.roomPath,
      data: updates,
    }).pipe(
      map(() => undefined),
      catchError((error: unknown) => {
        this.logger.error('BattleApiService.update', error);
        return throwError(() => error);
      }),
    );
  }
}
