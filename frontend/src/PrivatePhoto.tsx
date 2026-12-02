import { useEffect, useState } from "react";

type Props = {
  id: string;
  alt: string;
  agentToken?: string;
  accessToken?: string;
  className?: string;
  onZoom?: () => void;
};

export function PrivatePhoto({
  id,
  alt,
  agentToken,
  accessToken,
  className,
  onZoom
}: Props) {
  const [photo, setPhoto] = useState("");
  const [error, setError] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    let objectUrl = "";

    setPhoto("");
    setError(false);

    async function load() {
      try {
        const headers = new Headers();

        if (agentToken) {
          headers.set("x-agent-token", agentToken);
        }

        if (accessToken) {
          headers.set(
            "Authorization",
            `Bearer ${accessToken}`
          );
        }

        const response = await fetch(
          `/api/evidence/${encodeURIComponent(id)}/image`,
          {
            headers,
            signal: controller.signal,
            cache: "no-store"
          }
        );

        if (!response.ok) {
          throw new Error("Imagem indisponivel");
        }

        const blob = await response.blob();

        if (controller.signal.aborted) return;

        objectUrl = URL.createObjectURL(blob);
        setPhoto(objectUrl);

      } catch {
        if (!controller.signal.aborted) {
          setError(true);
        }
      }
    }

    load();

    return () => {
      controller.abort();

      if (objectUrl) {
        URL.revokeObjectURL(objectUrl);
      }
    };
  }, [id, agentToken, accessToken]);

  if (error) {
    return <p>Não foi possível carregar a fotografia.</p>;
  }

  if (!photo) {
    return <p>Carregando fotografia...</p>;
  }

  if (onZoom) {
    return (
      <button className="rh-photo" onClick={onZoom}>
        <img src={photo} alt={alt} />
        <span>CLIQUE PARA AMPLIAR</span>
      </button>
    );
  }

  return (
    <img
      className={className}
      src={photo}
      alt={alt}
    />
  );
}
