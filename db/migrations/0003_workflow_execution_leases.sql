ALTER TABLE `workflow_runs`
  ADD COLUMN `workerId` varchar(64) NULL,
  ADD COLUMN `heartbeatAt` timestamp NULL,
  ADD COLUMN `leaseExpiresAt` timestamp NULL,
  ADD COLUMN `attempt` int NOT NULL DEFAULT 1,
  ADD COLUMN `maxAttempts` int NOT NULL DEFAULT 3,
  ADD KEY `run_lease_idx` (`status`, `leaseExpiresAt`);
