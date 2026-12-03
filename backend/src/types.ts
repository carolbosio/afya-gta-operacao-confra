export type EvidenceStatus = "pending" | "approved" | "rejected";

export interface Scene {
  number: number;
  title: string;
  description: string;
  suggested?: boolean;
}

export interface Agent {
  id: string;
  codename: string;
  token: string;
  active: boolean;
  color: "Amarelo" | "Verde" | "Vermelho" | "Azul" | "Branco";
  createdAt: string;
  isDemo?: boolean;
  realName?: string;
  registeredAt?: string;
}

export interface Evidence {
  id: string;
  agentId: string;
  sceneNumber: number;
  blobUrl: string;
  mimeType: string;
  status: EvidenceStatus;
  submittedAt: string;
  reviewedAt?: string;
  reviewerId?: string;
  rejectionReason?: string;
  previousEvidenceId?: string;
  active: boolean;
}

export interface AgentSummary {
  agent: Agent;
  approvedCount: number;
  score: number;
  completionBonus: number;
  progress: number;
  completedAt?: string;
  evidence: Evidence[];
}
