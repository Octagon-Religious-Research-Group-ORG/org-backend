import { Injectable } from '@nestjs/common';
import {
  CATALOG_ACCOUNT_THROTTLE,
  CATALOG_DAILY_LIMIT_CODE,
} from '../config/throttle';
import { AccountThrottleGuard } from '../membership/account-throttle.guard';

/** The daily ration of offerings-catalogue changes per admin account. */
@Injectable()
export class CatalogThrottleGuard extends AccountThrottleGuard {
  protected override readonly ration = {
    ...CATALOG_ACCOUNT_THROTTLE,
    code: CATALOG_DAILY_LIMIT_CODE,
    message:
      "You've made today's catalogue changes for this account. Please come back tomorrow.",
  };
}
