import { describe, expect, it } from "vitest";
import { MemoryStore } from "./store.js";

describe("centralized mission scoring", () => {
  it("scores the first approved scene at 10, extras at 2, and adds completion bonus", async () => {
    const store = new MemoryStore();
    const agent = await store.createAgent("GHOST-01");
    for (let scene = 1; scene <= 8; scene++) {
      const evidence = await store.submitEvidence(agent.id, scene, "data:image/png;base64,a", "image/png");
      await store.reviewEvidence(evidence.id, "approved", "admin-1");
    }
    const summary = await store.summary(agent.id);
    expect(summary.approvedCount).toBe(8);
    expect(summary.score).toBe(44);
    expect(summary.completionBonus).toBe(20);
  });

  it("does not score rejected evidence or allow a replacement to retain the old score", async () => {
    const store = new MemoryStore();
    const agent = await store.createAgent("NOVA-02");
    const original = await store.submitEvidence(agent.id, 1, "data:image/png;base64,a", "image/png");
    await store.reviewEvidence(original.id, "rejected", "admin-1", "Fotografia diferente");
    expect((await store.summary(agent.id)).score).toBe(0);

    const replacement = await store.submitEvidence(agent.id, 1, "data:image/png;base64,b", "image/png");
    await store.reviewEvidence(replacement.id, "approved", "admin-1");
    expect((await store.summary(agent.id)).score).toBe(10);

    await store.reviewEvidence(replacement.id, "rejected", "admin-1", "Alteração da aprovação");
    expect((await store.summary(agent.id)).score).toBe(0);
  });

  it("does not count multiple submissions for the same scene", async () => {
    const store = new MemoryStore();
    const agent = await store.createAgent("FOX-03");
    for (let i = 0; i < 2; i++) {
      const evidence = await store.submitEvidence(agent.id, 4, "data:image/png;base64,a", "image/png");
      if (i === 0) await store.reviewEvidence(evidence.id, "rejected", "admin-1", "Inválida");
    }
    const finalEvidence = (await store.listEvidence({ agentId: agent.id, sceneNumber: 4 })).find(e => e.active)!;
    await store.reviewEvidence(finalEvidence.id, "approved", "admin-1");
    expect((await store.summary(agent.id)).approvedCount).toBe(1);
  });
});
