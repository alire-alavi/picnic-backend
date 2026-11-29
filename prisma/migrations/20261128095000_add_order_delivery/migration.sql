-- CreateEnum
CREATE TYPE "DeliveryMethod" AS ENUM ('SNAPP', 'PICKUP', 'IRAN_POST');

-- CreateTable
CREATE TABLE "OrderDelivery" (
    "orderId" TEXT NOT NULL,
    "method" "DeliveryMethod" NOT NULL,
    "currencyCode" TEXT NOT NULL,
    "shippingAmount" DECIMAL(65,30),
    "subtotal" DECIMAL(65,30) NOT NULL,
    "total" DECIMAL(65,30) NOT NULL,
    "minimumDays" INTEGER,
    "maximumDays" INTEGER,
    "destination" TEXT NOT NULL,
    "addressId" TEXT,

    CONSTRAINT "OrderDelivery_pkey" PRIMARY KEY ("orderId")
);

-- AddForeignKey
ALTER TABLE "OrderDelivery" ADD CONSTRAINT "OrderDelivery_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE CASCADE ON UPDATE CASCADE;

