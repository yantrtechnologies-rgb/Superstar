-- Fixed-window counters for rate limits on sign-in emails and password attempts.
CREATE TABLE "rate_limits" (
    "key" TEXT NOT NULL,
    "window_start" TIMESTAMP(3) NOT NULL,
    "count" INTEGER NOT NULL DEFAULT 1,
    CONSTRAINT "rate_limits_pkey" PRIMARY KEY ("key", "window_start")
);

CREATE INDEX "rate_limits_window_start_idx" ON "rate_limits"("window_start");