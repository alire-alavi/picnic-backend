ALTER TABLE "Order"
  ALTER COLUMN "userId" DROP NOT NULL,
  ADD COLUMN "guestTokenHash" TEXT,
  ADD COLUMN "cartMode" "SellingMode" NOT NULL DEFAULT 'RETAIL',
  ADD CONSTRAINT "Order_cart_owner_check" CHECK (
    ("userId" IS NOT NULL AND "guestTokenHash" IS NULL)
    OR ("userId" IS NULL AND "guestTokenHash" IS NOT NULL AND "orderStatus" = 'PENDING')
  );

CREATE INDEX "Order_userId_cartMode_orderStatus_idx"
  ON "Order" ("userId", "cartMode", "orderStatus");

CREATE UNIQUE INDEX "Order_guestTokenHash_cartMode_key"
  ON "Order" ("guestTokenHash", "cartMode");
