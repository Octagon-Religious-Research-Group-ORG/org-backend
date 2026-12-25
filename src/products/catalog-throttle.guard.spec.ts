import type { ExecutionContext } from '@nestjs/common';
import {
  CATALOG_ACCOUNT_THROTTLE,
  CATALOG_DAILY_LIMIT_CODE,
} from '../config/throttle';
import { CatalogThrottleGuard } from './catalog-throttle.guard';

describe('CatalogThrottleGuard', () => {
  it('stops an account at its daily ration of catalogue changes', () => {
    const context = {
      switchToHttp: () => ({
        getRequest: () => ({ auth: { payload: { sub: 'user_admin' } } }),
        getResponse: () => ({ header: jest.fn() }),
      }),
    } as unknown as ExecutionContext;
    const guard = new CatalogThrottleGuard();
    for (let n = 0; n < CATALOG_ACCOUNT_THROTTLE.limit; n++) {
      expect(guard.canActivate(context)).toBe(true);
    }
    expect(() => guard.canActivate(context)).toThrow(
      expect.objectContaining({
        status: 429,
        response: expect.objectContaining({
          code: CATALOG_DAILY_LIMIT_CODE,
        }) as unknown,
      }) as Error,
    );
  });
});
