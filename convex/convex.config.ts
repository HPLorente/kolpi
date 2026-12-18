import { defineApp } from "convex/server";
import { v } from "convex/values";
import auth from "@convex-dev/auth/convex.config";
import authPassword from "@convex-dev/auth/components/password/convex.config";
import authUsername from "@convex-dev/auth/components/username/convex.config";
import rateLimiter from "@convex-dev/rate-limiter/convex.config";
import resend from "@convex-dev/resend/convex.config";

const app = defineApp({
  env: {
    RESEND_API_KEY: v.optional(v.string()),
    RESEND_FROM_EMAIL: v.optional(v.string()),
    RESEND_TEST_MODE: v.optional(v.string()),
  },
});

app.use(auth);
app.use(authPassword, { name: "authPassword" });
app.use(authUsername, { name: "authUsername" });
app.use(rateLimiter);
app.use(resend);

export default app;
