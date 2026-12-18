import { HOUR, MINUTE, RateLimiter } from "@convex-dev/rate-limiter";
import { components } from "../_generated/api";

export const rateLimiter = new RateLimiter(components.rateLimiter, {
  guestBookingByPhone: {
    kind: "token bucket",
    rate: 5,
    period: HOUR,
    capacity: 5,
  },
  guestBookingGlobal: {
    kind: "token bucket",
    rate: 30,
    period: MINUTE,
    capacity: 30,
  },
  guestLookupByCode: {
    kind: "token bucket",
    rate: 15,
    period: MINUTE,
    capacity: 15,
  },
});
