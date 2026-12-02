import { useEffect, useMemo, useRef, useState } from "react";
import { PublicClientApplication } from "@azure/msal-browser";
import { api } from "./api";
import { PrivatePhoto } from "./PrivatePhoto";

type Scene = { number: number; title: string; description: string; suggested?: boolean };
type Evidence = { id: string; sceneNumber: number; status: "pending" | "approved" | "rejected"; blobUrl: string; rejectionReason?: string; active: boolean; submittedAt: string };
type Mission = { agent: { codename: string; color: string; isDemo?: boolean }; scenes: Scene[]; evidence: Evidence[]; approvedCount: number; score: number; completionBonus: number; progress: number };

function Header() {
  return <header className="hero">
    <div className="eyebrow">AFYA CENTRAL DE OPERAÇÕES</div>
    <h1 className="game-brand"><img className="afya-neon" src="/images/afya-neon.png" alt="Afya" /><span>GTA</span></h1>
    <h2>OPERAÇÃO CONFRA</h2>
    <p>SUAS FOTOS. SUA MISSÃO.</p>
  </header>;
}

function AgentView({ token }: { token: string }) {
  const [mission, setMission] = useState<Mission | null>(null);
  const [ranking, setRanking] = useState<any[]>([]);
  const [error, setError] = useState("");
  const [tab, setTab] = useState<"mission" | "ranking">("mission");

  async function load() {
    try {
      const currentMission = await api("/agent/mission", {}, token);
      setMission(currentMission);

      if (currentMission.agent.isDemo) {
        setRanking([{
          agent: currentMission.agent,
          approvedCount: currentMission.approvedCount,
          score: currentMission.score
        }]);
      } else {
        setRanking(await api("/ranking"));
      }
      setError("");
    } catch (e: any) { setError(e.message); }
  }
  useEffect(() => {
    load();
    const timer = window.setInterval(load, 10000);
    return () => window.clearInterval(timer);
  }, [token]);

  if (!mission) return <main className="shell"><Header /><div className="panel">{error || "Identificando agente..."}</div></main>;
  return <main className="shell">
    <Header />
    {mission.agent.isDemo && <div className="demo-banner">
      <strong>DEMONSTRAÇÃO</strong>
      <span>Esta é uma visão fictícia e não representa um colaborador real.</span>
    </div>}
    <section className="agent-summary">
      <div><small>CODINOME</small><strong>{mission.agent.codename}</strong></div>
      <div><small>PONTUAÇÃO</small><strong>{mission.score} pts</strong></div>
      <div><small>CENAS</small><strong>{mission.approvedCount}/8</strong></div>
    </section>
    <div className="progress-block">
      <div><span>Progresso da missão</span><strong>{Math.round(mission.progress)}%</strong></div>
      <div className="progress-track"><span style={{ width: `${mission.progress}%` }} /></div>
      {mission.completionBonus > 0 && <p className="bonus">Bônus de conclusão: +{mission.completionBonus} pontos</p>}
    </div>
    <nav className="tabs">
      <button className={tab === "mission" ? "active" : ""} onClick={() => setTab("mission")}>Minha missão</button>
      <button className={tab === "ranking" ? "active" : ""} onClick={() => setTab("ranking")}>Ranking geral</button>
    </nav>
    {tab === "mission" ? <section className="grid">
      {mission.scenes.map(scene => <SceneCard key={scene.number} scene={scene} evidence={mission.evidence.filter(e => e.sceneNumber === scene.number)} token={token} onChanged={load} />)}
    </section> : <Ranking ranking={ranking} />}
  </main>;
}

function SceneCard({ scene, evidence, token, onChanged }: { scene: Scene; evidence: Evidence[]; token: string; onChanged: () => void }) {
  const [preview, setPreview] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const camera = useRef<HTMLInputElement>(null);
  const gallery = useRef<HTMLInputElement>(null);
  const active = evidence.find(e => e.active);

  function select(selected?: File) {
    if (!selected) return;
    if (!/^image\/(jpeg|png|webp|heic|heif)$/.test(selected.type)) { setMessage("Selecione uma imagem válida."); return; }
    if (selected.size > 10 * 1024 * 1024) { setMessage("A imagem deve ter no máximo 10 MB."); return; }
    setFile(selected); setPreview(URL.createObjectURL(selected)); setMessage("");
  }
  async function submit() {
    if (!file) return;
    setBusy(true);
    try {
      const form = new FormData();
      form.append("photo", file);
      form.append("sceneNumber", String(scene.number));
      await api("/agent/evidence", { method: "POST", body: form }, token);
      setFile(null); setPreview(""); setMessage("Evidência enviada.");
      onChanged();
    } catch (e: any) { setMessage(e.message); }
    finally { setBusy(false); }
  }
  const statusLabel = active?.status === "approved"
    ? "Aprovada"
    : active?.status === "rejected"
      ? "Recusada"
      : active?.status === "pending"
        ? "Em análise"
        : "Pendente";
  return <article className="scene-card">
    <div className="scene-head"><span>CENA {String(scene.number).padStart(2, "0")}</span>{scene.suggested && <em>SUGESTÃO</em>}</div>
    <h3>{scene.title}</h3>
    <p>{scene.description}</p>
    <div className={`status ${active ? active.status : "not-submitted"}`}>{statusLabel}</div>
    {active?.status === "rejected" && <p className="reason">Motivo: {active.rejectionReason}</p>}
    {preview ? <img className="preview" src={preview} alt="Prévia da evidência" /> : active && <PrivatePhoto
          id={active.id}
          agentToken={token}
          className="preview"
          alt="Evidência enviada"
        />}
    {!active || active.status === "rejected" ? <div className="actions">
      <input ref={camera} hidden type="file" accept="image/*" capture="environment" onChange={e => select(e.target.files?.[0])} />
      <input ref={gallery} hidden type="file" accept="image/jpeg,image/png,image/webp,image/heic,image/heif" onChange={e => select(e.target.files?.[0])} />
      <button onClick={() => camera.current?.click()}>Abrir câmera</button>
      <button onClick={() => gallery.current?.click()} className="secondary">Galeria</button>
    </div> : null}
    {preview && <div className="actions">
      <button className="danger" onClick={() => { setFile(null); setPreview(""); }}>Remover</button>
      <button onClick={submit} disabled={busy}>{busy ? "Enviando..." : "Enviar evidência"}</button>
    </div>}
    {message && <p className="message">{message}</p>}
  </article>;
}

function Ranking({ ranking }: { ranking: any[] }) {
  return <section className="ranking">
    {ranking.map((row, index) => <div className="rank-row" key={row.agent.id}>
      <strong>{String(index + 1).padStart(2, "0")}</strong>
      <div><b>{row.agent.codename}</b><small>{row.approvedCount}/8 cenas</small></div>
      <strong>{row.score} pts</strong>
    </div>)}
  </section>;
}

function AdminView() {
  const isDemo = location.pathname === "/admin-demo";
  const [demoPassword, setDemoPassword] = useState("");
  const [client, setClient] = useState<PublicClientApplication | null>(null);
  const [accessToken, setAccessToken] = useState("");
  const [evidence, setEvidence] = useState<any[]>([]);
  const [agents, setAgents] = useState<any[]>([]);
  const [zoom, setZoom] = useState("");
  const [reviewing, setReviewing] = useState(false);
  const [filter, setFilter] = useState("pending");
  const [error, setError] = useState("");
  const tenant = import.meta.env.VITE_ENTRA_TENANT_ID;
  const clientId = import.meta.env.VITE_ENTRA_CLIENT_ID;

  async function login() {
    if (isDemo) {
      const token = "RH-DEMO:" + demoPassword;
      try {
        const response = await fetch("/api/admin/agents", {
          headers: { Authorization: "Bearer " + token }
        });
        if (!response.ok) {
          setError("Senha incorreta ou acesso indisponivel.");
          return;
        }
        setError("");
        setAccessToken(token);
        setDemoPassword("");
      } catch {
        setError("Nao foi possivel conectar ao servidor.");
      }
      return;
    }
    if (!tenant || !clientId) { setError("Configure VITE_ENTRA_TENANT_ID e VITE_ENTRA_CLIENT_ID."); return; }
    const msal = new PublicClientApplication({ auth: { clientId, authority: `https://login.microsoftonline.com/${tenant}` } });
    await msal.initialize();
    const result = await msal.loginPopup({ scopes: ["openid", "profile"] });
    setClient(msal); setAccessToken(result.accessToken);
  }
  async function load() {
    if (!accessToken) return;
    try {
      const headers = { Authorization: `Bearer ${accessToken}` };
      const ev = await fetch("/api/admin/evidence?status=all", { headers }).then(r => r.json());
      const ag = await fetch("/api/admin/agents", { headers }).then(r => r.json());
      setEvidence(ev.error ? [] : ev); setAgents(ag.error ? [] : ag); setError(ev.error || ag.error || "");
    } catch (e: any) { setError(e.message); }
  }
  useEffect(() => {
    if (!accessToken) return;
    load();
    const timer = window.setInterval(load, 10000);
    return () => window.clearInterval(timer);
  }, [accessToken]);

  const visibleEvidence = evidence.filter(
    item => filter === "all" || item.status === filter
  );

  const indicators = [
    { label: "AGENTES", value: agents.length, color: "cyan", icon: "◎" },
    { label: "AGUARDANDO", value: evidence.filter(e => e.status === "pending").length, color: "yellow", icon: "◷" },
    { label: "APROVADAS", value: evidence.filter(e => e.status === "approved").length, color: "green", icon: "✓" },
    { label: "REJEITADAS", value: evidence.filter(e => e.status === "rejected").length, color: "red", icon: "✕" }
  ];

  async function review(id: string, status: "approved" | "rejected", reason = "") {
    if (reviewing) return;
    setReviewing(true);
    try {
      const response = await fetch(`/api/admin/evidence/${id}/review`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${accessToken}`
        },
        body: JSON.stringify({ status, reason })
      });
      if (!response.ok) {
        const result = await response.json();
        throw new Error(result.error || "Falha na avaliacao");
      }
      await load();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setReviewing(false);
    }
  }

  async function createAgent() {
    const codename = window.prompt("Codinome do agente:");
    if (!codename) return;
    await fetch("/api/admin/agents", { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${accessToken}` }, body: JSON.stringify({ codename }) });
    load();
  }

  return <main className="shell rh-shell">
    <Header />
    {!accessToken ? <div className="panel admin-login"><h3>Painel Administrativo RH</h3><p>{isDemo ? "Ambiente de demonstracao restrito" : "Acesso protegido pelo Microsoft Entra ID."}</p>
    {isDemo && <input
      type="password"
      className="rh-demo-password"
      placeholder="Digite a senha temporaria"
      value={demoPassword}
      onChange={e => setDemoPassword(e.target.value)}
      onKeyDown={e => { if (e.key === "Enter") login(); }}
    />}{error && <p className="message">{error}</p>}<button onClick={login}>{isDemo ? "ACESSAR CENTRAL DE OPERACOES" : "Entrar com Entra ID"}</button></div> :
      <>
        <section className="rh-heading">
          <div>
            <h3>CENTRAL DE OPERAÇÕES</h3>
            <p>CONTROLE DE MISSÕES | RH</p>
            {isDemo && <small>AMBIENTE DE DEMONSTRAÇÃO</small>}
          </div>
          <button className="rh-exit" onClick={async () => {
            setAccessToken("");
            setEvidence([]);
            setAgents([]);
            setZoom("");
            setError("");
            if (!isDemo && client) {
              try { await client.logoutPopup(); } catch {}
            }
            setClient(null);
          }}>SAIR</button>
        </section>

        <section className="rh-indicators">
          {indicators.map(item => <div className={`rh-indicator ${item.color}`} key={item.label}>
            <span className="rh-indicator-icon">{item.icon}</span>
            <strong>{item.value}</strong>
            <small>{item.label}</small>
          </div>)}
        </section>

        <div className="rh-toolbar">
          <h3>CENTRAL DE EVIDÊNCIAS</h3>
          <button onClick={load}>↻ ATUALIZAR</button>
          {!isDemo && <button onClick={createAgent}>CADASTRAR AGENTE</button>}
        </div>

        <nav className="rh-tabs">
          {["pending","approved","rejected","all"].map(value =>
            <button key={value}
              className={`${value} ${filter === value ? "active" : ""}`}
              onClick={() => setFilter(value)}>
              {value === "pending" ? "◷ AGUARDANDO" :
               value === "approved" ? "✓ APROVADAS" :
               value === "rejected" ? "✕ REJEITADAS" : "TODAS"}
            </button>
          )}
        </nav>

        {error && <p className="message" role="alert">{error}</p>}

        {!visibleEvidence.length && <div className="rh-empty">
          <span>▧</span>
          <h3>NENHUMA EVIDÊNCIA NESTE FILTRO</h3>
          <p>As fotografias recebidas aparecerão aqui.</p>
          <small>Atualização automática a cada 10 segundos.</small>
        </div>}

        <section className="rh-evidence-grid">
          {visibleEvidence.map(item => <article className="rh-evidence-card" key={item.id}>
            <div className="rh-evidence-info">
              <small>CENA {String(item.sceneNumber).padStart(2,"0")}</small>
              <h3>{item.codename}</h3>
              <p>{new Date(item.submittedAt).toLocaleString("pt-BR")}</p>
            </div>

            <PrivatePhoto
              id={item.id}
              accessToken={accessToken}
              alt={`Evidência da cena ${item.sceneNumber}`}
              onZoom={() => setZoom(item.id)}
            />

            {item.status === "pending" ?
              <div className="rh-review">
                <button className="rh-approve" disabled={reviewing}
                  onClick={() => review(item.id, "approved")}>✓ APROVAR</button>
                <button className="rh-reject" disabled={reviewing}
                  onClick={() => {
                    const reason = window.prompt("Justificativa da rejeição:");
                    if (reason?.trim()) review(item.id, "rejected", reason.trim());
                  }}>✕ REJEITAR</button>
              </div> :
              <span className={`status ${item.status}`}>
                {item.status === "approved" ? "APROVADA" : "REJEITADA"}
              </span>
            }

            {item.rejectionReason && <p>Motivo: {item.rejectionReason}</p>}
          </article>)}
        </section>

        {zoom && <div className="rh-lightbox" onClick={() => setZoom("")}
          role="dialog" aria-modal="true" aria-label="Fotografia ampliada">
          <button onClick={() => setZoom("")}>✕ FECHAR</button>
          <PrivatePhoto
            id={zoom}
            accessToken={accessToken}
            alt="Evidência ampliada"
          />
        </div>}
      </>}
  </main>;
}

export default function App() {
  const token = useMemo(() => {
    const params = new URLSearchParams(location.search);
    if (location.pathname === "/demo" || params.get("demo") === "colaborador") {
      return "DEMO-AGENTE-TESTE";
    }
    return params.get("token") || "";
  }, []);
  return (["/admin", "/admin-demo"].includes(location.pathname)) ? <AdminView /> : token ? <AgentView token={token} /> : <main className="shell"><Header /><div className="panel"><h3>Acesso indisponível</h3><p>Utilize o QR Code individual recebido pela organização.</p></div></main>;
}
