import { useEffect, useState } from "react";
import { ShieldCheck } from "lucide-react";
import { Modal } from "./components";

const consentKey = "trazo.consentimientoIA";
type Pending = "grant" | "revoke" | (() => void);

export function useConsent(hasDirectKey: boolean) {
  const [allowed, setAllowed] = useState(
    () => localStorage.getItem(consentKey) === "1",
  );
  const [pending, setPending] = useState<Pending>();
  useEffect(() => {
    function sync(event: StorageEvent) {
      if (event.key === consentKey || event.key === null)
        setAllowed(event.newValue === "1");
    }
    window.addEventListener("storage", sync);
    return () => window.removeEventListener("storage", sync);
  }, []);

  function authorize(proceed: () => void) {
    if (allowed) proceed();
    else setPending(() => proceed);
  }

  const revoke = pending === "revoke";
  const cancel = () => setPending(undefined);
  function confirm() {
    if (revoke) localStorage.removeItem(consentKey);
    else localStorage.setItem(consentKey, "1");
    setAllowed(!revoke);
    cancel();
    if (typeof pending === "function") pending();
  }

  const privacy = (
    <div className="privacy">
      <h2>Privacidad</h2>
      <label>
        Procesamiento de fotos con IA
        <input
          type="checkbox"
          role="switch"
          checked={allowed}
          onChange={() => setPending(allowed ? "revoke" : "grant")}
        />
      </label>
      <small>
        {allowed
          ? "Puedes retirar el permiso cuando quieras."
          : "Te pediremos permiso antes de enviar una foto."}
      </small>
    </div>
  );

  const dialog = pending && (
    <Modal
      title={revoke ? "¿Retirar el permiso?" : "Tu foto y la IA"}
      close={cancel}
    >
      <div className="consent">
        <ShieldCheck />
        {revoke ? (
          <p>
            Volveremos a pedirte permiso antes de enviar otra foto. Tus dibujos
            guardados en este dispositivo se conservarán.
          </p>
        ) : (
          <>
            <p>
              Para crear tu dibujo en 9 pasos, enviamos tu foto de forma segura
              a nuestro servidor y a los servicios de IA de fal.ai u OpenAI.
              Solo se usa para ese dibujo y nuestro servidor no la guarda de
              forma permanente.
            </p>
            {hasDirectKey && (
              <p>
                Con una clave propia, la foto va directamente al servicio que
                elijas en Ajustes, incluido Google Gemini.
              </p>
            )}
            <p>
              Puedes retirar el permiso en Ajustes → Privacidad. Para calcar o
              practicar en modo local, la foto se queda en tu dispositivo.
            </p>
          </>
        )}
        <button className="primary" onClick={confirm}>
          {revoke ? "Retirar permiso" : "Permitir y continuar"}
        </button>
        <button className="secondary" onClick={cancel}>
          {revoke ? "Cancelar" : "Ahora no"}
        </button>
      </div>
    </Modal>
  );
  return { authorize, privacy, dialog };
}
