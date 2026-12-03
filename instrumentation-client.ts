import * as Sentry from "@sentry/nextjs";
import { sentryOptions } from "./lib/sentry";

const options = sentryOptions(process.env.SENTRY_DSN);
if (options) Sentry.init(options);

export const onRouterTransitionStart = Sentry.captureRouterTransitionStart;
