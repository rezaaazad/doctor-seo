-- CreateTable
CREATE TABLE "PluginEntitlement" (
    "owner" TEXT NOT NULL,
    "host" TEXT NOT NULL,
    "tier" TEXT NOT NULL,
    "expires" TIMESTAMP(3) NOT NULL,
    "revoked" BOOLEAN NOT NULL DEFAULT false,
    "aiLimit" INTEGER NOT NULL DEFAULT 200,
    "fixLimit" INTEGER NOT NULL DEFAULT 500,

    CONSTRAINT "PluginEntitlement_pkey" PRIMARY KEY ("owner","host")
);

-- CreateTable
CREATE TABLE "PluginChallenge" (
    "hash" TEXT NOT NULL,
    "owner" TEXT NOT NULL,
    "host" TEXT NOT NULL,
    "expires" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PluginChallenge_pkey" PRIMARY KEY ("hash")
);

-- CreateTable
CREATE TABLE "PluginConnection" (
    "id" TEXT NOT NULL,
    "owner" TEXT NOT NULL,
    "host" TEXT NOT NULL,
    "licenseExpires" TIMESTAMP(3),
    "created" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PluginConnection_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PluginNonce" (
    "connectionId" TEXT NOT NULL,
    "nonce" TEXT NOT NULL,
    "expires" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PluginNonce_pkey" PRIMARY KEY ("connectionId","nonce")
);

-- CreateTable
CREATE TABLE "FixResult" (
    "connectionId" TEXT NOT NULL,
    "batchId" TEXT NOT NULL,
    "reportId" TEXT NOT NULL,
    "results" JSONB NOT NULL,
    "created" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FixResult_pkey" PRIMARY KEY ("connectionId","batchId")
);

-- CreateTable
CREATE TABLE "RescanJob" (
    "id" TEXT NOT NULL,
    "connectionId" TEXT NOT NULL,
    "baseline" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "result" JSONB,
    "created" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RescanJob_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "PluginChallenge_expires_idx" ON "PluginChallenge"("expires");

-- CreateIndex
CREATE UNIQUE INDEX "PluginConnection_host_key" ON "PluginConnection"("host");

-- CreateIndex
CREATE INDEX "PluginNonce_expires_idx" ON "PluginNonce"("expires");

