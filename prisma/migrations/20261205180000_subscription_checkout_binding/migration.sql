-- CreateTable
CREATE TABLE "SubscriptionCheckout" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "planId" TEXT NOT NULL,
    "razorpayOrderId" TEXT,
    "razorpaySubscriptionId" TEXT,
    "isTrialAutopay" BOOLEAN NOT NULL DEFAULT false,
    "trialEndsAt" TIMESTAMP(3),
    "amount" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "razorpayPaymentId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completedAt" TIMESTAMP(3),

    CONSTRAINT "SubscriptionCheckout_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "SubscriptionCheckout_razorpayOrderId_key" ON "SubscriptionCheckout"("razorpayOrderId");

-- CreateIndex
CREATE UNIQUE INDEX "SubscriptionCheckout_razorpaySubscriptionId_key" ON "SubscriptionCheckout"("razorpaySubscriptionId");

-- CreateIndex
CREATE UNIQUE INDEX "SubscriptionCheckout_razorpayPaymentId_key" ON "SubscriptionCheckout"("razorpayPaymentId");

-- CreateIndex
CREATE INDEX "SubscriptionCheckout_companyId_status_idx" ON "SubscriptionCheckout"("companyId", "status");

-- AddForeignKey
ALTER TABLE "SubscriptionCheckout" ADD CONSTRAINT "SubscriptionCheckout_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SubscriptionCheckout" ADD CONSTRAINT "SubscriptionCheckout_planId_fkey" FOREIGN KEY ("planId") REFERENCES "SubscriptionPlan"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

