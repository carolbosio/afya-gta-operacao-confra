-- Azure SQL schema for AFYA GTA - Operação Confra
CREATE TABLE agents (
  id UNIQUEIDENTIFIER PRIMARY KEY,
  codename NVARCHAR(80) NOT NULL,
  token_hash NVARCHAR(64) NOT NULL UNIQUE,
  active BIT NOT NULL DEFAULT 1,
  color NVARCHAR(20) NOT NULL,
  created_at DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME()
);

CREATE TABLE scenes (
  scene_number TINYINT PRIMARY KEY,
  title NVARCHAR(100) NOT NULL,
  description_template NVARCHAR(500) NOT NULL,
  suggested BIT NOT NULL DEFAULT 0
);

CREATE TABLE evidences (
  id UNIQUEIDENTIFIER PRIMARY KEY,
  agent_id UNIQUEIDENTIFIER NOT NULL REFERENCES agents(id),
  scene_number TINYINT NOT NULL REFERENCES scenes(scene_number),
  blob_key NVARCHAR(500) NOT NULL,
  mime_type NVARCHAR(100) NOT NULL,
  status NVARCHAR(20) NOT NULL CHECK(status IN ('pending','approved','rejected')),
  active BIT NOT NULL DEFAULT 1,
  submitted_at DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
  reviewed_at DATETIME2 NULL,
  reviewer_id NVARCHAR(200) NULL,
  rejection_reason NVARCHAR(1000) NULL,
  previous_evidence_id UNIQUEIDENTIFIER NULL
);

CREATE TABLE admin_audit (
  id UNIQUEIDENTIFIER PRIMARY KEY DEFAULT NEWID(),
  action NVARCHAR(80) NOT NULL,
  reviewer_id NVARCHAR(200) NOT NULL,
  evidence_id UNIQUEIDENTIFIER NULL REFERENCES evidences(id),
  detail NVARCHAR(1000) NULL,
  created_at DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME()
);
