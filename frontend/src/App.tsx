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

function AgentView({ token, onInvalidToken }: { token: string; onInvalidToken: () => void }) {
  const [mission, setMission] = useState<Mission | null>(null);
  const [ranking, setRanking] = useState<any[]>([]);
  const [error, setError] = useState("");
  const [tab, setTab] = useState<"mission" | "ranking">("mission");

  async function load() {
    try {
      const currentMission = await api("/agent/mission", {}, token).catch((e: any) => {
        if (e.status === 401) {
          onInvalidToken();
          return null;
        }
        throw e;
      });

      if (!currentMission) return;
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


// COMPRESSAO AUTOMATICA DE FOTOGRAFIAS

async function compressEvidencePhoto(file: File): Promise<File> {
  const targetSize = 1024 * 1024;
  const maxDimension = 1600;

  if (file.size <= targetSize &&
      /^image\/(jpeg|png|webp)$/.test(file.type)) {
    return file;
  }

  const url = URL.createObjectURL(file);

  try {
    const image = new Image();

    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve();
      image.onerror = () => reject(
        new Error("Formato de imagem nao suportado pelo navegador.")
      );
      image.src = url;
    });

    const scale = Math.min(
      1,
      maxDimension / Math.max(
        image.naturalWidth,
        image.naturalHeight
      )
    );

    const canvas = document.createElement("canvas");

    canvas.width = Math.max(
      1, Math.round(image.naturalWidth * scale)
    );

    canvas.height = Math.max(
      1, Math.round(image.naturalHeight * scale)
    );

    const context = canvas.getContext("2d");

    if (!context) return file;

    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, canvas.width, canvas.height);

    context.drawImage(
      image, 0, 0, canvas.width, canvas.height
    );

    for (const quality of [0.85, 0.75, 0.65, 0.55, 0.45]) {
      const blob = await new Promise<Blob | null>(
        resolve => canvas.toBlob(
          resolve, "image/jpeg", quality
        )
      );

      if (blob && blob.size <= targetSize) {
        return new File(
          [blob],
          "evidencia.jpg",
          { type: "image/jpeg" }
        );
      }
    }

    const blob = await new Promise<Blob | null>(
      resolve => canvas.toBlob(
        resolve, "image/jpeg", 0.4
      )
    );

    if (blob && blob.size < file.size) {
      return new File(
        [blob],
        "evidencia.jpg",
        { type: "image/jpeg" }
      );
    }

    return file;

  } catch {
    // Preserva o envio original quando o navegador
    // nao consegue converter formatos como HEIC.
    return file;

  } finally {
    URL.revokeObjectURL(url);
  }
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
      setMessage("Preparando fotografia...");

      const compressed = await compressEvidencePhoto(file);

      setMessage("Enviando evidência...");

      form.append("photo", compressed);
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
      <button disabled={busy} onClick={() => camera.current?.click()}>Abrir câmera</button>
      <button disabled={busy} onClick={() => gallery.current?.click()} className="secondary">Galeria</button>
    </div> : null}
    {preview && <div className="actions">
      <button disabled={busy} className="danger" onClick={() => { setFile(null); setPreview(""); }}>Remover</button>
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
  const [agentSearch, setAgentSearch] = useState("");
  const [showAgents, setShowAgents] = useState(false);
  const [registration, setRegistration] = useState<{
    open: boolean;
    total: number;
    available: number;
    registered: number;
  } | null>(null);

  const [changingRegistration, setChangingRegistration] = useState(false);

  async function loadRegistration() {
    if (isDemo || !accessToken) return;

    try {
      const result = await api("/admin/registration", {
        headers: {
          Authorization: "Bearer " + accessToken
        }
      });

      setRegistration(result);

    } catch (e: any) {
      setError(e.message);
    }
  }

  async function toggleRegistration() {
    if (!registration || changingRegistration) return;

    const open = !registration.open;

    if (!window.confirm(
      open
        ? "Deseja abrir as inscricoes?"
        : "Deseja encerrar as inscricoes?"
    )) return;

    setChangingRegistration(true);

    try {
      await api("/admin/registration", {
        method: "POST",
        headers: {
          Authorization: "Bearer " + accessToken
        },
        body: JSON.stringify({ open })
      });

      await loadRegistration();

    } catch (e: any) {
      setError(e.message);
    } finally {
      setChangingRegistration(false);
    }
  }

  useEffect(() => {
    if (isDemo || !accessToken) return;

    loadRegistration();

    const timer = window.setInterval(
      loadRegistration, 10000
    );

    return () => window.clearInterval(timer);
  }, [accessToken]);


  const [recovery, setRecovery] = useState<{
    codename: string;
    url: string;
    dataUrl: string;
  } | null>(null);

  const [recovering, setRecovering] = useState(false);

  async function recoverAccess(id: string, codename: string) {
    if (recovering) return;

    if (!window.confirm(
      "Recuperar acesso do agente " + codename +
      "? O acesso anterior sera invalidado."
    )) return;

    setRecovering(true);
    setError("");

    try {
      const result = await api(
        "/admin/agents/" + id + "/recover",
        {
          method: "POST",
          headers: {
            Authorization: "Bearer " + accessToken
          }
        }
      );

      setRecovery(result);

    } catch (e: any) {
      setError(e.message);
    } finally {
      setRecovering(false);
    }
  }


  const [error, setError] = useState("");
  const tenant = import.meta.env.VITE_ENTRA_TENANT_ID;
  const clientId = import.meta.env.VITE_ENTRA_CLIENT_ID;


  async function login() {
    setError("");

    if (!demoPassword.trim()) {
      setError("Informe a senha de acesso.");
      return;
    }

    try {
      if (isDemo) {
        const token = "RH-DEMO:" + demoPassword;

        const response = await fetch("/api/admin/agents", {
          headers: {
            Authorization: "Bearer " + token
          }
        });

        if (!response.ok) {
          throw new Error("Senha incorreta.");
        }

        setAccessToken(token);
      } else {
        const result = await api("/admin/login", {
          method: "POST",
          body: JSON.stringify({
            password: demoPassword
          })
        });

        setAccessToken(result.token);
      }

      setDemoPassword("");

    } catch (e: any) {
      setError(e.message);
    }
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

  const officialEvidence = evidence.filter(
    e => e.agentId !== "00000000-0000-4000-8000-000000000001"
  );

  const indicators = [
    { label: "AGENTES", value: agents.length, color: "cyan", icon: "◎" },
    { label: "AGUARDANDO", value: officialEvidence.filter(e => e.status === "pending").length, color: "yellow", icon: "◷" },
    { label: "APROVADAS", value: officialEvidence.filter(e => e.status === "approved").length, color: "green", icon: "✓" },
    { label: "REJEITADAS", value: officialEvidence.filter(e => e.status === "rejected").length, color: "red", icon: "✕" }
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
    {!accessToken ? <div className="panel admin-login"><h3>Painel Administrativo RH</h3><p>{isDemo ? "Ambiente de demonstracao restrito" : "Acesso exclusivo da equipe de RH."}</p>
    {<input
      type="password"
      className="rh-demo-password"
      placeholder="Digite sua senha de acesso"
      value={demoPassword}
      onChange={e => setDemoPassword(e.target.value)}
      onKeyDown={e => { if (e.key === "Enter") login(); }}
    />}{error && <p className="message">{error}</p>}<button onClick={login}>{isDemo ? "ACESSAR CENTRAL DE OPERACOES" : "ACESSAR CENTRAL DE OPERACOES"}</button></div> :
      <>
        <section className="rh-heading">
          <div>
            <h3>CENTRAL DE OPERAÇÕES</h3>
            <p>CONTROLE DE MISSÕES | RH</p>
            {isDemo && <small>AMBIENTE DE DEMONSTRAÇÃO</small>}
          </div>
          <button className="rh-exit" onClick={async () => {
            if (!isDemo) {
              try {
                await fetch("/api/admin/logout", {
                  method: "POST",
                  headers: {
                    Authorization: "Bearer " + accessToken
                  }
                });
              } catch {}
            }
            setRecovery(null);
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


        <section className="panel rh-agent-management">
          <h3>GERENCIAMENTO DE AGENTES</h3>

          <div className="rh-registration-summary">
            <div>
              <strong>76</strong>
              <small>CAPACIDADE</small>
            </div>
            <div>
              <strong>{agents.filter(a => !a.isDemo && a.realName).length}</strong>
              <small>CADASTRADOS</small>
            </div>
            <div>
              <strong>{Math.max(0, 76 - agents.filter(a => !a.isDemo).length)}</strong>
              <small>DISPONÍVEIS</small>
            </div>
          </div>

          <button onClick={() => setShowAgents(!showAgents)}>
            {showAgents ? "OCULTAR AGENTES" : "VISUALIZAR AGENTES"}
          </button>

          {showAgents && <>
            <input
              className="rh-agent-search"
              placeholder="Pesquisar nome ou codinome"
              value={agentSearch}
              onChange={e => setAgentSearch(e.target.value)}
            />

            <div className="rh-agent-list">
              {agents.filter(a =>
                !a.isDemo &&
                ((a.realName || "") + " " + a.codename)
                  .toLowerCase()
                  .includes(agentSearch.toLowerCase())
              ).map(a =>
                <article className="rh-agent-item" key={a.id}>
                  <div>
                    <h3>{a.realName || "Nome não informado"}</h3>
                    <strong>AGENTE {a.codename.toUpperCase()}</strong>
                    
                  </div>
                  <div>
                    <strong>{a.score || 0} pts</strong>
                    <p>{a.approvedCount || 0}/8 cenas</p>
                    <small>{a.active ? "ATIVO" : "BLOQUEADO"}</small>
                    {!isDemo && a.active && <button
                      className="rh-recover-button"
                      disabled={recovering}
                      onClick={() => recoverAccess(a.id, a.codename)}
                    >
                      RECUPERAR ACESSO
                    </button>}

                  </div>
                </article>
              )}
            </div>

            {!agents.some(a => !a.isDemo) &&
              <p>Nenhum colaborador cadastrado.</p>}
          </>}
        </section>

        
        {!isDemo && registration && (
          <section className="panel registration-control">
            <h3>CENTRAL DE RECRUTAMENTO</h3>

            <div className="registration-numbers">
              <div>
                <strong>{registration.total}</strong>
                <small>VAGAS TOTAIS</small>
              </div>
              <div>
                <strong>{registration.registered}</strong>
                <small>INSCRITOS</small>
              </div>
              <div>
                <strong>{registration.available}</strong>
                <small>DISPONIVEIS</small>
              </div>
            </div>

            <p className={registration.open
              ? "registration-open"
              : "registration-closed"}>
              INSCRICOES {registration.open
                ? "ABERTAS"
                : "ENCERRADAS"}
            </p>

            <button
              disabled={changingRegistration}
              onClick={toggleRegistration}>
              {registration.open
                ? "ENCERRAR INSCRICOES"
                : "ABRIR INSCRICOES"}
            </button>
          </section>
        )}

<div className="rh-toolbar">
          <h3>CENTRAL DE EVIDÊNCIAS</h3>
          <button onClick={load}>↻ ATUALIZAR</button>
          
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
              {item.realName && <p className="rh-real-name">
                COLABORADOR: {item.realName}
              </p>}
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


        {recovery && <div className="rh-lightbox"
          role="dialog" aria-modal="true">
          <section className="panel recovery-panel">
            <h3>ACESSO RECUPERADO</h3>
            <h2>AGENTE {recovery.codename.toUpperCase()}</h2>
            <p>Solicite ao colaborador que escaneie este QR Code.</p>
            <img src={recovery.dataUrl}
              alt="QR Code individual de recuperacao" />
            <button onClick={async () => {
              try {
                await navigator.clipboard.writeText(recovery.url);
                window.alert("Link copiado!");
              } catch {
                window.alert("Utilize o QR Code exibido.");
              }
            }}>COPIAR LINK INDIVIDUAL</button>
            <button onClick={() => setRecovery(null)}>
              FECHAR
            </button>
          </section>
        </div>}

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


function RegistrationView({ onRegistered }: {
  onRegistered: (token: string) => void
}) {
  const [realName, setRealName] = useState("");
  const [codename, setCodename] = useState("");
  const [codenames, setCodenames] = useState<string[]>([]);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [registered, setRegistered] = useState<{
    codename: string;
    token: string;
    color: string;
  } | null>(null);

  async function loadCodenames() {
    try {
      const data = await api("/register/codenames");
      setCodenames(data.codenames);
      setOpen(data.open);
      setCodename(current =>
        data.codenames.includes(current) ? current : ""
      );
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadCodenames();
    const timer = window.setInterval(loadCodenames, 10000);
    return () => window.clearInterval(timer);
  }, []);

  async function register() {
    if (busy || !open || !codename || realName.trim().length < 3) return;

    setBusy(true);
    setError("");

    try {
      const result = await api("/register", {
        method: "POST",
        body: JSON.stringify({
          realName: realName.trim(),
          codename
        })
      });

      localStorage.setItem("afya-agent-token", result.token);
      setRegistered(result);
    } catch (e: any) {
      setError(e.message);
      await loadCodenames();
    } finally {
      setBusy(false);
    }
  }

  return <main className="shell">
    <Header />

    <section className="panel recruitment-panel">

      {registered ? <>
        <div className="recruitment-eyebrow">
          ACESSO AUTORIZADO
        </div>

        <p>SUA IDENTIDADE SECRETA É</p>

        <h2 className="secret-identity">
          AGENTE {registered.codename.toUpperCase()}
        </h2>

        

        <p>
          Oito missões. Uma identidade secreta.
          Sua operação começa agora!
        </p>

        <button onClick={() => onRegistered(registered.token)}>
          ACESSAR MINHAS MISSÕES
        </button>

      </> : <>
        <div className="recruitment-eyebrow">
          CENTRAL DE RECRUTAMENTO
        </div>

        <h2>{loading ? "CENTRAL DE OPERAÇÕES" :
          open ? "ESCOLHA SUA IDENTIDADE SECRETA" :
          "AGUARDE O INÍCIO DA OPERAÇÃO"}</h2>

        <p>
          Uma nova identidade. Oito missões.
          Uma operação inesquecível.
        </p>

        {loading ? <p>Carregando agentes...</p> :

          !open ? <p className="recruitment-notice">
            As inscrições ainda não estão abertas.
          </p> :

          codenames.length === 0 ?
            <p className="recruitment-notice">
              TODAS AS IDENTIDADES FORAM RESERVADAS.
            </p> :

          <form onSubmit={e => {
            e.preventDefault();
            register();
          }}>

            <div className="recruitment-count">
              {codenames.length} DE 76 AGENTES DISPONÍVEIS
            </div>

            <label htmlFor="real-name">
              SEU NOME COMPLETO
            </label>

            <input
              id="real-name"
              value={realName}
              onChange={e => setRealName(e.target.value)}
              placeholder="Digite seu nome completo"
              autoComplete="name"
              maxLength={150}
              required
            />

            <label htmlFor="secret-agent">
              ESCOLHA SEU AGENTE SECRETO
            </label>

            <select
              id="secret-agent"
              value={codename}
              onChange={e => setCodename(e.target.value)}
              required
            >
              <option value="">
                Selecione seu codinome
              </option>

              {codenames.map(name =>
                <option key={name} value={name}>
                  AGENTE {name.toUpperCase()}
                </option>
              )}
            </select>

            <p className="recruitment-privacy">
              Seu nome real será visível exclusivamente
              para o RH. No ranking, aparecerá apenas
              seu codinome.
            </p>

            <button
              type="submit"
              disabled={busy || !codename ||
                realName.trim().length < 3}
            >
              {busy ? "REGISTRANDO AGENTE..." :
                "INICIAR MINHA OPERAÇÃO"}
            </button>

          </form>
        }
      </>}

      {error && <p className="message" role="alert">
        {error}
      </p>}

    </section>
  </main>;
}


export default function App() {
  const [token, setToken] = useState(() => {
    const params = new URLSearchParams(location.search);

    if (
      location.pathname === "/demo" ||
      params.get("demo") === "colaborador"
    ) {
      window.history.replaceState({}, "", "/");
      return localStorage.getItem("afya-agent-token") || "";
    }

    const recoveredToken =
      new URLSearchParams(location.hash.slice(1)).get("token") ||
      params.get("token");

    if (recoveredToken) {
      localStorage.setItem("afya-agent-token", recoveredToken);
      window.history.replaceState({}, "", location.pathname);
      return recoveredToken;
    }

    return localStorage.getItem("afya-agent-token") || "";
  });

  if (["/admin", "/admin-demo"].includes(location.pathname)) {
    return <AdminView />;
  }

  if (token) {
    return <AgentView token={token} onInvalidToken={() => {
      localStorage.removeItem("afya-agent-token");
      window.history.replaceState({}, "", "/");
      setToken("");
    }} />;
  }

  return <RegistrationView onRegistered={setToken} />;
}
