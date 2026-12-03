import { randomUUID } from "node:crypto";
import { getSupabase } from "./supabase.js";
import type { Store } from "./store.js";
import type {
  Agent,
  Evidence,
  EvidenceStatus,
  AgentSummary
} from "./types.js";

const COLORS: Agent["color"][] = [
  "Amarelo", "Verde", "Vermelho", "Azul", "Branco"
];

function mapAgent(row: any): Agent {
  return {
    id: row.id,
    codename: row.codename,
    token: row.token,
    active: row.active,
    color: row.color,
    createdAt: row.created_at,
    isDemo: row.is_demo,
    realName: row.real_name ?? undefined,
    registeredAt: row.registered_at ?? undefined
  };
}

function mapEvidence(row: any): Evidence {
  return {
    id: row.id,
    agentId: row.agent_id,
    sceneNumber: row.scene_number,
    blobUrl: row.blob_url,
    mimeType: row.mime_type,
    status: row.status,
    submittedAt: row.submitted_at,
    reviewedAt: row.reviewed_at ?? undefined,
    reviewerId: row.reviewer_id ?? undefined,
    rejectionReason: row.rejection_reason ?? undefined,
    previousEvidenceId: row.previous_evidence_id ?? undefined,
    active: row.active
  };
}

export class SupabaseStore implements Store {
  private db = getSupabase();


  async availableCodenames(): Promise<string[]> {
    const { data, error } = await this.db
      .from("agent_codenames")
      .select("codename")
      .order("codename");

    if (error) throw new Error(error.message);

    const agents = await this.listAgents();
    const used = new Set(
      agents.map(a => a.codename.toLowerCase())
    );

    return (data ?? [])
      .map(row => row.codename)
      .filter(name => !used.has(name.toLowerCase()));
  }

  async registerAgent(
    realName: string,
    codename: string
  ): Promise<Agent> {
    const { data, error } = await this.db.rpc(
      "register_agent",
      {
        p_real_name: realName,
        p_codename: codename
      }
    );

    if (error) throw new Error(error.message);

    return mapAgent(
      Array.isArray(data) ? data[0] : data
    );
  }


  async recoverAgentAccess(id: string): Promise<string> {
    const { data, error } = await this.db.rpc(
      "recover_agent_access",
      { p_agent_id: id }
    );

    if (error) throw new Error(error.message);

    return String(data);
  }


  async getRegistrationStatus(): Promise<boolean> {
    const { data, error } = await this.db
      .from("event_settings")
      .select("registration_open")
      .eq("id", 1)
      .single();

    if (error) throw new Error(error.message);

    return data.registration_open === true;
  }

  async setRegistrationStatus(open: boolean): Promise<void> {
    const { error } = await this.db
      .from("event_settings")
      .update({
        registration_open: open,
        updated_at: new Date().toISOString()
      })
      .eq("id", 1)
      .select("id")
      .single();

    if (error) throw new Error(error.message);
  }

  async listAgents(): Promise<Agent[]> {
    const { data, error } = await this.db
      .from("agents")
      .select("*")
      .eq("is_demo", false)
      .order("created_at");

    if (error) throw new Error(error.message);
    return (data ?? []).map(mapAgent);
  }

  async createAgent(codename: string): Promise<Agent> {
    const agents = await this.listAgents();
    const used = agents.filter(a => a.active);

    const { data, error } = await this.db
      .from("agents")
      .insert({
        id: randomUUID(),
        codename,
        token: randomUUID().replaceAll("-", ""),
        active: true,
        color: COLORS[used.length % COLORS.length],
        created_at: new Date().toISOString(),
        is_demo: false
      })
      .select()
      .single();

    if (error) throw new Error(error.message);
    return mapAgent(data);
  }

  async setAgentActive(id: string, active: boolean): Promise<void> {
    const { data, error } = await this.db
      .from("agents")
      .update({ active })
      .eq("id", id)
      .select("id")
      .single();

    if (error || !data) {
      throw new Error(error?.message || "Agent not found");
    }
  }

  async getAgentByToken(token: string): Promise<Agent | undefined> {
    const { data, error } = await this.db
      .from("agents")
      .select("*")
      .eq("token", token)
      .eq("active", true)
      .maybeSingle();

    if (error) throw new Error(error.message);
    return data ? mapAgent(data) : undefined;
  }

  async getAgent(id: string): Promise<Agent | undefined> {
    const { data, error } = await this.db
      .from("agents")
      .select("*")
      .eq("id", id)
      .maybeSingle();

    if (error) throw new Error(error.message);
    return data ? mapAgent(data) : undefined;
  }

  async listEvidence(filters: {
    status?: EvidenceStatus | "all";
    agentId?: string;
    sceneNumber?: number;
  } = {}): Promise<Evidence[]> {
    let query = this.db.from("evidence").select("*");

    if (filters.status && filters.status !== "all") {
      query = query.eq("status", filters.status);
    }

    if (filters.agentId) {
      query = query.eq("agent_id", filters.agentId);
    }

    if (filters.sceneNumber !== undefined) {
      query = query.eq("scene_number", filters.sceneNumber);
    }

    const result: Evidence[] = [];
    const pageSize = 500;

    for (let offset = 0; ; offset += pageSize) {
      const { data, error } = await query
        .order("submitted_at", { ascending: false })
        .order("id")
        .range(offset, offset + pageSize - 1);

      if (error) throw new Error(error.message);

      result.push(...(data ?? []).map(mapEvidence));

      if (!data || data.length < pageSize) break;
    }

    return result;
  }

  async getEvidence(id: string): Promise<Evidence | undefined> {
    const { data, error } = await this.db
      .from("evidence")
      .select("*")
      .eq("id", id)
      .maybeSingle();

    if (error) throw new Error(error.message);
    return data ? mapEvidence(data) : undefined;
  }

  async submitEvidence(
    agentId: string,
    sceneNumber: number,
    blobUrl: string,
    mimeType: string
  ): Promise<Evidence> {
    const { data, error } = await this.db.rpc(
      "submit_evidence",
      {
        p_agent_id: agentId,
        p_scene_number: sceneNumber,
        p_blob_url: blobUrl,
        p_mime_type: mimeType
      }
    );

    if (error) throw new Error(error.message);
    return mapEvidence(Array.isArray(data) ? data[0] : data);
  }

  async reviewEvidence(
    id: string,
    status: "approved" | "rejected",
    reviewerId: string,
    reason?: string
  ): Promise<Evidence> {
    const { data, error } = await this.db.rpc(
      "review_evidence",
      {
        p_id: id,
        p_status: status,
        p_reviewer_id: reviewerId,
        p_reason: reason ?? null
      }
    );

    if (error) throw new Error(error.message);
    return mapEvidence(Array.isArray(data) ? data[0] : data);
  }

  async summary(agentId: string): Promise<AgentSummary> {
    const agent = await this.getAgent(agentId);

    if (!agent) throw new Error("Agent not found");

    const evidence = await this.listEvidence({ agentId });

    const approved = evidence
      .filter(e => e.active && e.status === "approved")
      .sort((a, b) =>
        (a.reviewedAt ?? "").localeCompare(b.reviewedAt ?? "")
      );

    const approvedCount = approved.length;

    const score = approvedCount === 0
      ? 0
      : 10 + Math.max(0, approvedCount - 1) * 2;

    const completionBonus = approvedCount === 8 ? 20 : 0;

    const completedAt = approvedCount === 8
      ? approved.at(-1)?.reviewedAt
      : undefined;

    return {
      agent,
      approvedCount,
      score: score + completionBonus,
      completionBonus,
      progress: (approvedCount / 8) * 100,
      completedAt,
      evidence
    };
  }


  async ranking(): Promise<AgentSummary[]> {
    const [agents, evidence] = await Promise.all([
      this.listAgents(),
      this.listEvidence({ status: "approved" })
    ]);

    const grouped = new Map<string, Evidence[]>();

    for (const item of evidence) {
      if (!item.active) continue;

      const items = grouped.get(item.agentId) || [];
      items.push(item);
      grouped.set(item.agentId, items);
    }

    const summaries: AgentSummary[] = agents.map(agent => {
      const approved = (grouped.get(agent.id) || [])
        .sort((a, b) =>
          (a.reviewedAt || "").localeCompare(b.reviewedAt || "")
        );

      const approvedCount = approved.length;

      const score = approvedCount === 0
        ? 0
        : 10 + Math.max(0, approvedCount - 1) * 2;

      const completionBonus = approvedCount === 8 ? 20 : 0;

      return {
        agent,
        approvedCount,
        score: score + completionBonus,
        completionBonus,
        progress: (approvedCount / 8) * 100,
        completedAt: approvedCount === 8
          ? approved.at(-1)?.reviewedAt
          : undefined,
        evidence: []
      };
    });

    return summaries.sort((a, b) =>
      b.score - a.score ||
      (a.completedAt && b.completedAt
        ? a.completedAt.localeCompare(b.completedAt)
        : a.completedAt
          ? -1
          : b.completedAt
            ? 1
            : a.agent.codename.localeCompare(b.agent.codename))
    );
  }

  async audit(
    action: string,
    reviewerId: string,
    evidenceId?: string,
    detail?: string
  ): Promise<void> {
    const { error } = await this.db
      .from("audits")
      .insert({
        id: randomUUID(),
        action,
        reviewer_id: reviewerId,
        evidence_id: evidenceId ?? null,
        detail: detail ?? null,
        created_at: new Date().toISOString()
      });

    if (error) throw new Error(error.message);
  }
}
