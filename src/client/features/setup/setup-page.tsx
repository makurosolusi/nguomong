import { useQuery } from "@tanstack/react-query";
import { TriangleAlert } from "lucide-react";
import { createContext, useCallback, useContext, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router";
import { Badge } from "../../components/ui";
import { SetupLayout } from "../../layouts/setup-layout";
import { baseUrlOfRedirectUri, redirectToBaseOrigin } from "../../lib/base-url";
import { queryClient } from "../../lib/api-client";
import { safeRedirect } from "../../routes/access";
import { SESSION_KEY } from "../../routes/session";
import { BasicsStep } from "./components/basics-step";
import { ClaimStep } from "./components/claim-step";
import { EngineStep } from "./components/engine-step";
import { GoogleStep } from "./components/google-step";
import { OwnerScreen } from "./components/owner-screen";
import { ReviewStep } from "./components/review-step";
import { ClaimedScreen, LoadErrorScreen, LoadingScreen } from "./components/status-screens";
import { SuccessScreen } from "./components/success-screen";
import { UnlockScreen } from "./components/unlock-screen";
import { useMagicLink } from "./hooks/use-magic-link";
import { useWizard, type Wizard } from "./hooks/use-wizard";
import { CLAIM_CALLBACK_URL } from "./lib/auth-client";
import { fetchSetup, type SetupErrorKind, type SetupSnapshot } from "./lib/api";
import { frameFor } from "./lib/frame";
import { entryScreen } from "./lib/steps";
import "./setup.strings";

const SETUP_KEY = ["setup", "state"] as const;

type Body =
  | { kind: "loading" }
  | { kind: "error"; retry: () => void }
  | { kind: "claimed" }
  | { kind: "ready"; snapshot: SetupSnapshot; wizard: Wizard; magic: { checking: boolean; error: SetupErrorKind | null }; refresh: () => Promise<unknown>; redirect: string | null; finish: (to: string) => void; markClaimed: () => void; leave: () => void };

const BodyContext = createContext<Body>({ kind: "loading" });

/** Layout route of /setup: loads the state, owns the wizard, and frames whichever screen applies. */
export function SetupRoot() {
  const query = useQuery({ queryKey: SETUP_KEY, queryFn: fetchSetup });
  const [claimedHere, setClaimedHere] = useState(false);
  if (claimedHere || query.data === null) return <Framed body={{ kind: "claimed" }} keys={["done"]} current={0} />;
  if (query.isError) return <Framed body={{ kind: "error", retry: () => void query.refetch() }} keys={["signin"]} current={0} />;
  if (!query.data) return <Framed body={{ kind: "loading" }} keys={["signin"]} current={0} />;
  // Before Ready mounts: the magic-link exchange must not set the claim cookie on a host Google will not return to.
  if (redirectToBaseOrigin(baseUrlOfRedirectUri(query.data.google?.redirectUri ?? ""))) return <Framed body={{ kind: "loading" }} keys={["signin"]} current={0} />;
  return <Ready snapshot={query.data} refresh={() => query.refetch()} onClaimed={() => setClaimedHere(true)} />;
}

function Framed({ body, keys, current }: { body: Body; keys: string[]; current: number }) {
  const { t } = useTranslation("setup");
  return (
    <BodyContext value={body}>
      <SetupLayout steps={keys.map((k) => t(`steps.${k}`))} current={current} />
    </BodyContext>
  );
}

function Ready({ snapshot, refresh, onClaimed }: { snapshot: SetupSnapshot; refresh: () => Promise<unknown>; onClaimed: () => void }) {
  const navigate = useNavigate();
  const wizard = useWizard(snapshot, refresh);
  const magic = useMagicLink(refresh);
  const [redirect, setRedirect] = useState<string | null>(null);
  const screen = entryScreen(snapshot.claimMode, snapshot.claimSession);
  const frame = frameFor({ mode: snapshot.claimMode, screen, steps: wizard.steps, step: wizard.step, done: redirect !== null });

  const leave = useCallback(() => {
    // The cached session still says "unclaimed"; drop it so the next route loader sees the owner.
    queryClient.removeQueries({ queryKey: SESSION_KEY });
    queryClient.removeQueries({ queryKey: SETUP_KEY });
    void navigate(safeRedirect(redirect) ?? CLAIM_CALLBACK_URL);
  }, [navigate, redirect]);

  const markClaimed = useCallback(() => {
    queryClient.removeQueries({ queryKey: SESSION_KEY });
    onClaimed();
  }, [onClaimed]);

  return <Framed body={{ kind: "ready", snapshot, wizard, magic, refresh, redirect, finish: setRedirect, markClaimed, leave }} keys={frame.keys} current={frame.current} />;
}

/** Index route of /setup: the screen for the current state, inside the layout's card. */
export function SetupBody() {
  const body = useContext(BodyContext);
  if (body.kind === "loading") return <LoadingScreen />;
  if (body.kind === "error") return <LoadErrorScreen onRetry={body.retry} />;
  if (body.kind === "claimed") return <ClaimedScreen />;
  return <ReadyBody {...body} />;
}

function WizardProgress({ wizard }: { wizard: Wizard }) {
  const { t } = useTranslation("setup");
  const percent = Math.round(((wizard.steps.indexOf(wizard.step) + 1) / wizard.steps.length) * 100);
  return (
    <div className="-mt-2 mb-6 h-1.5 overflow-hidden rounded-full bg-secondary" role="progressbar" aria-label={t("common.progress")} aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}>
      <div className="h-full rounded-full transition-[width] duration-500 ease-out" style={{ width: `${percent}%`, background: "var(--primary)" }} />
    </div>
  );
}

function Notice({ children }: { children: ReactNode }) {
  return <div className="mb-5 flex items-start gap-2.5 rounded-xl border border-warning/40 bg-warning/10 p-3 text-sm">{children}</div>;
}

function ReadyBody({ snapshot, wizard, magic, refresh, redirect, finish, markClaimed, leave }: Extract<Body, { kind: "ready" }>) {
  const { t } = useTranslation("setup");
  const screen = entryScreen(snapshot.claimMode, snapshot.claimSession);
  if (redirect !== null) return <SuccessScreen onContinue={leave} />;
  if (screen === "owner") return <OwnerScreen ownerHint={snapshot.ownerHint} />;
  if (screen === "unlock") return <UnlockScreen tokenFile={snapshot.tokenFile} checkingLink={magic.checking} linkError={magic.error} onUnlocked={() => void refresh()} />;

  return (
    <>
      {snapshot.claimMode === "first_login" && (
        <Notice>
          <TriangleAlert className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden="true" />
          <div className="space-y-1">
            <Badge variant="danger">{t("firstLogin.badge")}</Badge>
            <p className="text-muted-foreground">{t("firstLogin.warning")}</p>
          </div>
        </Notice>
      )}
      <WizardProgress wizard={wizard} />
      <div key={wizard.step} className="rise">
        {wizard.step === "basics" && <BasicsStep wizard={wizard} />}
        {wizard.step === "google" && <GoogleStep wizard={wizard} redirectUri={snapshot.google?.redirectUri ?? ""} />}
        {wizard.step === "engine" && <EngineStep wizard={wizard} />}
        {wizard.step === "review" && <ReviewStep wizard={wizard} snapshot={snapshot} />}
        {wizard.step === "claim" && <ClaimStep wizard={wizard} baseUrl={baseUrlOfRedirectUri(snapshot.google?.redirectUri ?? "")} onClaimed={finish} onAlreadyClaimed={markClaimed} />}
      </div>
    </>
  );
}
