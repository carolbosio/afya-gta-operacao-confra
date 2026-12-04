import { randomBytes, timingSafeEqual, createHash } from "node:crypto";
import { resolve as resolvePath } from "node:path";
import { fileURLToPath as localFileURLToPath } from "node:url";
import express from "express";
import cors from "cors";
import multer from "multer";
import jwt from "jsonwebtoken";
import jwksRsa from "jwks-rsa";
import QRCode from "qrcode";
import { config } from "./config.js";
import { MemoryStore, type Store } from "./store.js";
import { SCENES } from "./scenes.js";
import { SupabaseStore } from "./supabase-store.js";
import { uploadPhoto, downloadPhoto } from "./photo-storage.js";

export function createApp(store: Store = new MemoryStore()) {
  const app = express();
  app.use(cors({ origin: config.corsOrigin }));
  app.use(express.json({ limit: "1mb" }));

  const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 10 * 1024 * 1024, files: 1 },
    fileFilter: (_req, file, cb) => {
      if (!/^image\/(jpeg|png|webp|heic|heif)$/.test(file.mimetype)) return cb(new Error("Only JPEG, PNG, WEBP, HEIC or HEIF images are allowed"));
      cb(null, true);
    }
  });


  // AUTENTICACAO ADMINISTRATIVA RH

  const rhSessions = new Map<string, number>();

  let rhFailedAttempts = 0;
  let rhBlockedUntil = 0;

  function secureEqual(a: string, b: string) {
    const x = createHash("sha256").update(a).digest();
    const y = createHash("sha256").update(b).digest();
    return timingSafeEqual(x, y);
  }

  app.post("/api/admin/login", (req, res) => {
    res.setHeader("Cache-Control", "no-store");

    const password = process.env.RH_ADMIN_PASSWORD;

    if (!password || password.length < 16) {
      return res.status(503).json({
        error: "Acesso administrativo ainda nao configurado."
      });
    }

    const now = Date.now();

    if (now < rhBlockedUntil) {
      return res.status(429).json({
        error: "Muitas tentativas. Aguarde 15 minutos."
      });
    }

    const supplied = typeof req.body.password === "string"
      ? req.body.password : "";

    if (!secureEqual(supplied, password)) {
      rhFailedAttempts++;

      if (rhFailedAttempts >= 5) {
        rhBlockedUntil = now + 15 * 60 * 1000;
        rhFailedAttempts = 0;
      }

      return res.status(401).json({
        error: "Senha incorreta."
      });
    }

    rhFailedAttempts = 0;

    for (const [key, expires] of rhSessions) {
      if (expires <= now) rhSessions.delete(key);
    }

    if (rhSessions.size >= 20) {
      return res.status(429).json({
        error: "Limite de sessoes administrativas atingido."
      });
    }

    const token = "RH-SESSION:" +
      randomBytes(32).toString("hex");

    rhSessions.set(token, now + 12 * 60 * 60 * 1000);

    res.json({ token });
  });

  app.post("/api/admin/logout", (req, res) => {
    const token = req.headers.authorization?.slice(7);

    if (token) rhSessions.delete(token);

    res.json({ ok: true });
  });

  async function verifyRh(req: express.Request, res: express.Response, next: express.NextFunction) {
    if (process.env.NODE_ENV === "test") {
      (req as any).rhId = "test-admin";
      return next();
    }


    const sessionHeader = req.headers.authorization;

    if (sessionHeader?.startsWith("Bearer RH-SESSION:")) {
      const token = sessionHeader.slice(7);
      const expires = rhSessions.get(token);

      if (!expires || expires <= Date.now()) {
        rhSessions.delete(token);

        return res.status(401).json({
          error: "Sessao expirada. Entre novamente."
        });
      }

      (req as any).rhId = "rh-admin";
      (req as any).rhDemo = false;

      return next();
    }

    const demoPassword = process.env.RH_DEMO_PASSWORD;
    const demoHeader = req.headers.authorization;

    if (demoHeader?.startsWith("Bearer RH-DEMO:")) {
      if (
        (process.env.CODESPACES !== "true" &&
         process.env.RH_DEMO_ENABLED !== "true") ||
        !demoPassword ||
        demoHeader !== "Bearer RH-DEMO:" + demoPassword
      ) {
        return res.status(401).json({
          error: "Acesso de demonstracao negado"
        });
      }

      (req as any).rhId = "rh-demo";
      (req as any).rhDemo = true;
      return next();
    }

    return res.status(401).json({
      error: "Acesso administrativo nao autorizado."
    });
  }


  function requireAgent(req: express.Request, res: express.Response, next: express.NextFunction) {
    const token = req.headers["x-agent-token"];
    if (typeof token !== "string") return res.status(401).json({ error: "Agent token required" });
    store.getAgentByToken(token).then(agent => {
      if (!agent) return res.status(401).json({ error: "Invalid or disabled agent token" });
      if (
        agent.isDemo &&
        process.env.RH_DEMO_ENABLED !== "true" &&
        !(agent.id === "00000000-0000-4000-8000-000000000001" &&
          /^[a-f0-9]{64}$/.test(token))
      ) {
        return res.status(403).json({
          error: "Modo de demonstracao desativado."
        });
      }

      (req as any).agent = agent;
      next();
    }).catch(next);
  }

  app.get("/api/health", (_req, res) => res.json({ status: "ok", storage: config.storage.connectionString ? "azure-blob-configured" : "not-configured", database: config.sql.server ? "azure-sql-configured" : "memory-development-store" }));

  app.get("/api/scenes", (_req, res) => {
    res.json(SCENES);
  });

  app.get("/api/demo/access", async (_req, res) => {
    if (process.env.RH_DEMO_ENABLED !== "true") {
      return res.status(403).json({
        error: "Modo de demonstracao desativado."
      });
    }

    const origin = config.corsOrigin || "http://localhost:5173";
    const missionUrl = `${origin}/mission?token=DEMO-AGENTE-TESTE`;
    res.json({
      codename: "AGENTE TESTE",
      isDemo: true,
      token: "DEMO-AGENTE-TESTE",
      url: missionUrl,
      dataUrl: await QRCode.toDataURL(missionUrl)
    });
  });


  // RECRUTAMENTO DE AGENTES SECRETOS


  app.get("/api/admin/registration", verifyRh, async (req, res, next) => {
    try {
      res.setHeader("Cache-Control", "no-store");

      if ((req as any).rhDemo) {
        return res.status(403).json({
          error: "Indisponivel no modo demo."
        });
      }

      if (!(store instanceof SupabaseStore)) {
        return res.status(503).json({
          error: "Banco de dados indisponivel."
        });
      }

      const open = await store.getRegistrationStatus();
      const available = await store.availableCodenames();

      res.json({
        open,
        total: 76,
        available: available.length,
        registered: 76 - available.length
      });

    } catch (error) { next(error); }
  });

  app.post("/api/admin/registration", verifyRh, async (req, res, next) => {
    try {
      res.setHeader("Cache-Control", "no-store");

      if ((req as any).rhDemo) {
        return res.status(403).json({
          error: "Indisponivel no modo demo."
        });
      }

      if (!(store instanceof SupabaseStore)) {
        return res.status(503).json({
          error: "Banco de dados indisponivel."
        });
      }

      if (typeof req.body.open !== "boolean") {
        return res.status(400).json({
          error: "Status invalido."
        });
      }

      await store.setRegistrationStatus(req.body.open);

      await store.audit(
        req.body.open
          ? "registration_opened"
          : "registration_closed",
        (req as any).rhId
      );

      res.json({ open: req.body.open });

    } catch (error) { next(error); }
  });

  app.get("/api/register/codenames", async (_req, res, next) => {
    try {
      res.setHeader("Cache-Control", "no-store");

      if (!(store instanceof SupabaseStore)) {
        return res.status(503).json({
          error: "Cadastro indisponivel"
        });
      }

      const codenames = await store.availableCodenames();

      res.json({
        open: (await store.getRegistrationStatus()),
        total: 76,
        available: codenames.length,
        codenames
      });
    } catch (error) {
      next(error);
    }
  });

  app.post("/api/register", async (req, res, next) => {
    try {
      res.setHeader("Cache-Control", "no-store");

      if ((!(store instanceof SupabaseStore) || !(await store.getRegistrationStatus()))) {
        return res.status(403).json({
          error: "Inscricoes encerradas ou ainda nao iniciadas."
        });
      }

      if (!(store instanceof SupabaseStore)) {
        return res.status(503).json({
          error: "Cadastro indisponivel"
        });
      }

      const realName = typeof req.body.realName === "string"
        ? req.body.realName.trim()
        : "";

      const codename = typeof req.body.codename === "string"
        ? req.body.codename.trim()
        : "";

      if (realName.length < 3 || realName.length > 150) {
        return res.status(400).json({
          error: "Informe seu nome completo."
        });
      }

      if (!codename || codename.length > 80) {
        return res.status(400).json({
          error: "Escolha seu agente secreto."
        });
      }

      const agent = await store.registerAgent(
        realName,
        codename
      );

      res.status(201).json({
        codename: agent.codename,
        token: agent.token,
        color: agent.color
      });

    } catch (error: any) {
      
      if (error.message?.includes("Inscricoes encerradas")) {
        return res.status(403).json({
          error: "Inscricoes encerradas."
        });
      }

      if (error.message?.includes("Codinome indisponivel")) {
        return res.status(409).json({
          error: "Este agente ja foi escolhido. Selecione outro."
        });
      }

      if (error.message?.includes("Codinome invalido")) {
        return res.status(400).json({
          error: "Agente secreto invalido."
        });
      }

      return res.status(500).json({
        error: "Nao foi possivel concluir o cadastro."
      });
    }
  });

  app.get("/api/agent/mission", requireAgent, async (req, res, next) => {
    try {
      const agent = (req as any).agent;
      const summary = await store.summary(agent.id);
      const personalizedScenes = SCENES.map(scene => ({
        ...scene,
        description: scene.number === 5 ? scene.description.replace("{{COR}}", agent.color) : scene.description
      }));
      res.setHeader("Cache-Control", "no-store");

      res.json({
        ...summary,
        agent: {
          id: agent.id,
          codename: agent.codename,
          color: agent.color,
          active: agent.active,
          isDemo: agent.isDemo
        },
        scenes: personalizedScenes
      });
    } catch (error) { next(error); }
  });

  app.post("/api/agent/evidence", requireAgent, upload.single("photo"), async (req, res, next) => {
    try {
      const sceneNumber = Number(req.body.sceneNumber);
      if (!req.file) return res.status(400).json({ error: "A photo is required" });
      const agent = (req as any).agent;
      const existing = await store.listEvidence({ agentId: agent.id, sceneNumber });
      const active = existing.find(e => e.active);
      if (active?.status === "approved" || active?.status === "pending") {
        return res.status(409).json({ error: "This scene already has an active approved or pending evidence" });
      }
      if (!SCENES.some(s => s.number === sceneNumber)) {
        return res.status(400).json({ error: "Cena invalida" });
      }

      const blobUrl = store instanceof SupabaseStore
        ? await uploadPhoto(
            agent.id,
            sceneNumber,
            req.file.buffer,
            req.file.mimetype
          )
        : `data:${req.file.mimetype};base64,${req.file.buffer.toString("base64")}`;
      const evidence = await store.submitEvidence(agent.id, sceneNumber, blobUrl, req.file.mimetype);
      res.status(201).json(evidence);
    } catch (error) { next(error); }
  });

  app.get("/api/ranking", async (_req, res, next) => {
    try {
      const ranking = await store.ranking();
      res.json(ranking.map(row => ({
        agent: {
          id: row.agent.id,
          codename: row.agent.codename
        },
        approvedCount: row.approvedCount,
        score: row.score,
        completionBonus: row.completionBonus,
        progress: row.progress,
        completedAt: row.completedAt
      })));
    } catch (error) { next(error); }
  });

  app.get("/api/admin/evidence", verifyRh, async (req, res, next) => {
    try {
      const status = typeof req.query.status === "string" ? req.query.status as any : "all";
      const evidence = await store.listEvidence({
        status,
        agentId: typeof req.query.agentId === "string" ? req.query.agentId : undefined,
        sceneNumber: req.query.sceneNumber ? Number(req.query.sceneNumber) : undefined
      });
      const visible = (req as any).rhDemo
        ? evidence.filter(e => e.agentId === "00000000-0000-4000-8000-000000000001")
        : evidence;
      const enriched = await Promise.all(
        visible.map(async e => {
          const agent = await store.getAgent(e.agentId);
          return {
            ...e,
            codename: agent?.codename,
            realName: agent?.realName
          };
        })
      );
      res.json(enriched);
    } catch (error) { next(error); }
  });

  app.get("/api/admin/agents", verifyRh, async (req, res, next) => {
    try {
      const demoAgent = (req as any).rhDemo
        ? await store.getAgent("00000000-0000-4000-8000-000000000001")
        : undefined;

      const agents = (req as any).rhDemo
        ? (demoAgent ? [demoAgent] : [])
        : await store.listAgents();
      res.json(await Promise.all(
        agents.map(async agent => {
          const summary = await store.summary(agent.id);
          return {
            ...agent,
            token: undefined,
            ...summary,
            agent: {
              ...summary.agent,
              token: undefined
            }
          };
        })
      ));
    } catch (error) { next(error); }
  });


  app.post("/api/admin/agents", verifyRh, (_req, res) => {
    res.status(403).json({
      error: "Utilize o cadastro coletivo de agentes."
    });
  });

  app.post("/api/admin/agents/:id/status", verifyRh, async (req, res, next) => {
    if ((req as any).rhDemo) {
      return res.status(403).json({ error: "Indisponivel no modo demo" });
    }

    try {
      await store.setAgentActive(String(req.params.id), Boolean(req.body.active));
      res.json({ ok: true });
    } catch (error) { next(error); }
  });

  app.post("/api/admin/evidence/:id/review", verifyRh, async (req, res, next) => {
    try {
      
      if ((req as any).rhDemo) {
        const item = (await store.listEvidence()).find(
          e => e.id === req.params.id
        );
        if (!item || item.agentId !== "00000000-0000-4000-8000-000000000001") {
          return res.status(403).json({ error: "Acesso negado" });
        }
      }
      const status = req.body.status;
      if (!["approved", "rejected"].includes(status)) return res.status(400).json({ error: "Invalid review status" });
      if (status === "rejected" && !String(req.body.reason || "").trim()) return res.status(400).json({ error: "A rejection reason is required" });
      const evidence = await store.reviewEvidence(String(req.params.id), status, (req as any).rhId, req.body.reason);
      res.json(evidence);
    } catch (error) { next(error); }
  });


  app.post("/api/admin/agents/:id/recover", verifyRh, async (req, res, next) => {
    try {
      res.setHeader("Cache-Control", "no-store");

      if ((req as any).rhDemo) {
        return res.status(403).json({
          error: "Indisponivel no modo demo."
        });
      }

      if (!(store instanceof SupabaseStore)) {
        return res.status(503).json({
          error: "Recuperacao indisponivel."
        });
      }

      const id = String(req.params.id);
      const agent = await store.getAgent(id);

      if (!agent || agent.isDemo || !agent.active) {
        return res.status(400).json({
          error: "Agente inexistente ou bloqueado."
        });
      }

      const token = await store.recoverAgentAccess(id);

      const url =
        "https://afya-gta-operacao-confra.onrender.com/mission#token=" +
        encodeURIComponent(token);

      const dataUrl = await QRCode.toDataURL(url);

      await store.audit(
        "recover_agent_access",
        (req as any).rhId,
        undefined,
        id
      );

      res.json({
        codename: agent.codename,
        url,
        dataUrl
      });

    } catch (error) { next(error); }
  });

  app.post("/api/admin/agents/:id/qr", verifyRh, async (req, res, next) => {
    if ((req as any).rhDemo) {
      return res.status(403).json({ error: "Indisponivel no modo demo" });
    }

    try {
      const agent = await store.getAgent(String(req.params.id));
      if (!agent) return res.status(404).json({ error: "Agent not found" });
      const originHeader = req.headers.origin;
      const origin = typeof originHeader === "string" ? originHeader : "http://localhost:5173";
      const missionUrl = `${origin}/mission?token=${encodeURIComponent(agent.token)}`;
      res.json({ dataUrl: await QRCode.toDataURL(missionUrl), url: missionUrl });
    } catch (error) { next(error); }
  });

  app.get("/api/evidence/:id/image", async (req, res, next) => {
    try {
      const evidenceId = String(req.params.id);

      if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(evidenceId)) {
        return res.status(400).json({ error: "Invalid evidence ID" });
      }

      const evidence = store instanceof SupabaseStore
        ? await store.getEvidence(evidenceId)
        : (await store.listEvidence()).find(e => e.id === evidenceId);
      if (!evidence) return res.status(404).json({ error: "Evidence not found" });
      const agentToken = req.headers["x-agent-token"];
      let allowed = false;
      if (typeof agentToken === "string") {
        const agent = await store.getAgentByToken(agentToken);

        allowed = Boolean(
          agent &&
          agent.active &&
          agent.id === evidence.agentId &&
          (!agent.isDemo ||
            process.env.RH_DEMO_ENABLED === "true" ||
            (agent.id === "00000000-0000-4000-8000-000000000001" &&
              /^[a-f0-9]{64}$/.test(agentToken)))
        );
      }
      if (!allowed) {
        await verifyRh(req, res, () => {
          allowed = !(req as any).rhDemo ||
            evidence.agentId === "00000000-0000-4000-8000-000000000001";
        });
        if (res.headersSent) return;
        if (!allowed) return res.status(403).json({
          error: "Evidence access denied"
        });
      }
      if (evidence.blobUrl.startsWith("data:")) {
        const comma = evidence.blobUrl.indexOf(",");
        res.setHeader("Content-Type", evidence.mimeType);
        res.setHeader("Cache-Control", "private, no-store");
        res.send(Buffer.from(evidence.blobUrl.slice(comma + 1), "base64"));
        return;
      }
      if (store instanceof SupabaseStore) {
        const photo = await downloadPhoto(evidence.blobUrl);
        res.setHeader("Content-Type", evidence.mimeType);
        res.setHeader("Cache-Control", "private, no-store");
        res.setHeader("X-Content-Type-Options", "nosniff");
        res.send(photo);
        return;
      }

      res.status(503).json({ error: "Storage unavailable" });
    } catch (error) { next(error); }
  });


  // RENDER_STATIC_FRONTEND
  if (process.env.NODE_ENV === "production") {
    const frontendDist = localFileURLToPath(
      new URL("../../frontend/dist/", import.meta.url)
    );

    app.use(express.static(frontendDist));

    app.get(new RegExp("^(?!/api(?:/|$)).*"), (_req, res) => {
      res.sendFile(resolvePath(frontendDist, "index.html"));
    });
  }

  app.use((error: any, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    const status = error.code === "LIMIT_FILE_SIZE" ? 400 : error.message?.includes("Only JPEG") ? 400 : error.status || 500;
    res.status(status).json({ error: error.message || "Internal server error" });
  });
  return app;
}

if (process.argv[1]?.endsWith("/server.ts") || process.argv[1]?.endsWith("/server.js")) {
  const app = createApp(new SupabaseStore());
  app.listen(config.port, () => console.log(`AFYA API listening on port ${config.port}`));
}
