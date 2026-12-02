import { describe, expect, it } from "vitest";
import request from "supertest";
import { createApp } from "./server.js";
import { MemoryStore } from "./store.js";

process.env.NODE_ENV = "test";

describe("agent and RH integration flow", () => {
  it("provides a separately identified demo agent and QR access", async () => {
    const store = new MemoryStore();
    const app = createApp(store);
    const demo = await store.getAgentByToken("DEMO-AGENTE-TESTE");
    expect(demo?.codename).toBe("AGENTE TESTE");
    expect(demo?.isDemo).toBe(true);

    const mission = await request(app).get("/api/agent/mission").set("x-agent-token", "DEMO-AGENTE-TESTE");
    expect(mission.status).toBe(200);
    expect(mission.body.agent.isDemo).toBe(true);
    expect(mission.body.scenes).toHaveLength(8);
    expect(mission.body.scenes[4].description).toContain("Azul");

    const access = await request(app).get("/api/demo/access");
    expect(access.status).toBe(200);
    expect(access.body.url).toContain("DEMO-AGENTE-TESTE");
    expect(access.body.dataUrl).toMatch(/^data:image\/png/);
  });
  it("creates and submits one evidence, then reviews it", async () => {
    const store = new MemoryStore();
    const app = createApp(store);
    const agent = await store.createAgent("TEST-AGENT");
    const png = Buffer.from("89504e470d0a1a0a", "hex");

    const mission = await request(app).get("/api/agent/mission").set("x-agent-token", agent.token);
    expect(mission.status).toBe(200);
    expect(mission.body.scenes).toHaveLength(8);
    expect(mission.body.scenes[4].description).toContain(agent.color);

    const submit = await request(app).post("/api/agent/evidence")
      .set("x-agent-token", agent.token)
      .field("sceneNumber", "1")
      .attach("photo", png, { filename: "evidence.png", contentType: "image/png" });
    expect(submit.status).toBe(201);

    const approve = await request(app).post(`/api/admin/evidence/${submit.body.id}/review`)
      .send({ status: "approved" });
    expect(approve.status).toBe(200);

    const reviewedMission = await request(app).get("/api/agent/mission").set("x-agent-token", agent.token);
    expect(reviewedMission.body.approvedCount).toBe(1);
    expect(reviewedMission.body.score).toBe(10);
  });

  it("rejects non-image uploads", async () => {
    const store = new MemoryStore();
    const agent = await store.createAgent("FILE-TEST");
    const app = createApp(store);
    const response = await request(app).post("/api/agent/evidence")
      .set("x-agent-token", agent.token)
      .field("sceneNumber", "2")
      .attach("photo", Buffer.from("text"), { filename: "file.txt", contentType: "text/plain" });
    expect(response.status).toBe(400);
  });
});
