-- CreateEnum
CREATE TYPE "ProcurementScope" AS ENUM ('CART_READ', 'CART_WRITE', 'CHECKOUT_DELIVERY');

-- CreateEnum
CREATE TYPE "ProcurementAction" AS ENUM ('ADD_CART_ITEM', 'REMOVE_CART_ITEM', 'SET_ORDER_DELIVERY');

-- CreateTable
CREATE TABLE "ProcurementTool" (
    "id" TEXT NOT NULL,
    "buyerId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "scopes" "ProcurementScope"[],
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "revokedAt" TIMESTAMP(3),

    CONSTRAINT "ProcurementTool_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProcurementActivity" (
    "id" TEXT NOT NULL,
    "toolId" TEXT NOT NULL,
    "action" "ProcurementAction" NOT NULL,
    "orderId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ProcurementActivity_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ProcurementTool_tokenHash_key" ON "ProcurementTool"("tokenHash");

-- CreateIndex
CREATE INDEX "ProcurementTool_buyerId_idx" ON "ProcurementTool"("buyerId");

-- CreateIndex
CREATE INDEX "ProcurementActivity_toolId_createdAt_idx" ON "ProcurementActivity"("toolId", "createdAt");

-- AddForeignKey
ALTER TABLE "ProcurementTool" ADD CONSTRAINT "ProcurementTool_buyerId_fkey" FOREIGN KEY ("buyerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProcurementActivity" ADD CONSTRAINT "ProcurementActivity_toolId_fkey" FOREIGN KEY ("toolId") REFERENCES "ProcurementTool"("id") ON DELETE CASCADE ON UPDATE CASCADE;

