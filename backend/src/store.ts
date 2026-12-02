import { randomUUID } from "node:crypto";
import { SCENES } from "./scenes.js";
import type { Agent, Evidence, EvidenceStatus, AgentSummary } from "./types.js";

export interface Store {
  listAgents(): Promise<Agent[]>;
  createAgent(codename: string): Promise<Agent>;
  setAgentActive(id: string, active: boolean): Promise<void>;
  getAgentByToken(token: string): Promise<Agent | undefined>;
  getAgent(id: string): Promise<Agent | undefined>;
  listEvidence(filters?: { status?: EvidenceStatus | "all"; agentId?: string; sceneNumber?: number }): Promise<Evidence[]>;
  submitEvidence(agentId: string, sceneNumber: number, blobUrl: string, mimeType: string): Promise<Evidence>;
  reviewEvidence(id: string, status: "approved" | "rejected", reviewerId: string, reason?: string): Promise<Evidence>;
  summary(agentId: string): Promise<AgentSummary>;
  ranking(): Promise<AgentSummary[]>;
  audit(action: string, reviewerId: string, evidenceId?: string, detail?: string): Promise<void>;
}

const COLORS: Agent["color"][] = ["Amarelo", "Verde", "Vermelho", "Azul", "Branco"];

export class MemoryStore implements Store {
  private agents = new Map<string, Agent>();
  private evidence = new Map<string, Evidence>();
  private audits: { action: string; reviewerId: string; evidenceId?: string; detail?: string; at: string }[] = [];

  constructor() {
    const demo: Agent = {
      id: "00000000-0000-4000-8000-000000000001",
      codename: "AGENTE TESTE",
      token: "DEMO-AGENTE-TESTE",
      active: true,
      color: "Azul",
      createdAt: new Date().toISOString(),
      isDemo: true
    };
    this.agents.set(demo.id, demo);
  }

  async listAgents() { return [...this.agents.values()].filter(agent => !agent.isDemo); }
  async createAgent(codename: string) {
    const id = randomUUID();
    const used = [...this.agents.values()].filter(a => a.active && !a.isDemo);
    const color = COLORS[used.length % COLORS.length];
    const agent: Agent = { id, codename, token: randomUUID().replaceAll("-", ""), active: true, color, createdAt: new Date().toISOString() };
    this.agents.set(id, agent);
    return agent;
  }
  async setAgentActive(id: string, active: boolean) {
    const agent = this.agents.get(id);
    if (!agent) throw new Error("Agent not found");
    this.agents.set(id, { ...agent, active });
  }
  async getAgentByToken(token: string) {
    return [...this.agents.values()].find(a => a.token === token && a.active);
  }
  async getAgent(id: string) { return this.agents.get(id); }
  async listEvidence(filters: { status?: EvidenceStatus | "all"; agentId?: string; sceneNumber?: number } = {}) {
    return [...this.evidence.values()].filter(e =>
      (!filters.status || filters.status === "all" || e.status === filters.status) &&
      (!filters.agentId || e.agentId === filters.agentId) &&
      (!filters.sceneNumber || e.sceneNumber === filters.sceneNumber)
    ).sort((a,b) => b.submittedAt.localeCompare(a.submittedAt));
  }
  async submitEvidence(agentId: string, sceneNumber: number, blobUrl: string, mimeType: string) {
    if (!SCENES.some(s => s.number === sceneNumber)) throw new Error("Invalid scene");
    if (!this.agents.has(agentId)) throw new Error("Agent not found");
    const previous = [...this.evidence.values()].filter(e => e.agentId === agentId && e.sceneNumber === sceneNumber).at(-1);
    if (previous) this.evidence.set(previous.id, { ...previous, active: false });
    const evidence: Evidence = {
      id: randomUUID(), agentId, sceneNumber, blobUrl, mimeType, status: "pending",
      submittedAt: new Date().toISOString(), previousEvidenceId: previous?.id, active: true
    };
    this.evidence.set(evidence.id, evidence);
    return evidence;
  }
  async reviewEvidence(id: string, status: "approved" | "rejected", reviewerId: string, reason?: string) {
    const evidence = this.evidence.get(id);
    if (!evidence) throw new Error("Evidence not found");
    const updated: Evidence = { ...evidence, status, reviewedAt: new Date().toISOString(), reviewerId, rejectionReason: status === "rejected" ? reason : undefined };
    this.evidence.set(id, updated);
    await this.audit(status === "approved" ? "EVIDENCE_APPROVED" : "EVIDENCE_REJECTED", reviewerId, id, reason);
    return updated;
  }
  async summary(agentId: string): Promise<AgentSummary> {
    const agent = this.agents.get(agentId);
    if (!agent) throw new Error("Agent not found");
    const evidence = await this.listEvidence({ agentId });
    const activeApproved = evidence.filter(e => e.status === "approved" && e.active);
    const ordered = [...activeApproved].sort((a,b) => a.reviewedAt!.localeCompare(b.reviewedAt!));
    const approvedCount = ordered.length;
    const score = approvedCount === 0 ? 0 : 10 + Math.max(0, approvedCount - 1) * 2;
    const completionBonus = approvedCount === 8 ? 20 : 0;
    const completedAt = approvedCount === 8 ? ordered.at(-1)?.reviewedAt : undefined;
    return { agent, approvedCount, score: score + completionBonus, completionBonus, progress: (approvedCount / 8) * 100, completedAt, evidence };
  }
  async ranking() {
    const summaries = await Promise.all([...this.agents.values()].filter(a => !a.isDemo).map(a => this.summary(a.id)));
    return summaries.sort((a,b) => b.score - a.score || (a.completedAt && b.completedAt ? a.completedAt.localeCompare(b.completedAt) : a.completedAt ? -1 : b.completedAt ? 1 : a.agent.codename.localeCompare(b.agent.codename)));
  }
  async audit(action: string, reviewerId: string, evidenceId?: string, detail?: string) {
    this.audits.push({ action, reviewerId, evidenceId, detail, at: new Date().toISOString() });
  }
}
