import { useCallback, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { AppHeader } from "../../components/app-header";
import { useTheme } from "../../lib/use-theme";
import { ApiKeyBar } from "./components/api-key-bar";
import { ComparePanel } from "./components/compare-panel";
import { Composer, GenerateButton } from "./components/composer";
import { GenerationStatus } from "./components/generation-status";
import { FineTune } from "./components/fine-tune";
import { HistoryRail } from "./components/history-rail";
import { PlayerCard } from "./components/player-card";
import { MobileBar } from "./components/mobile-bar";
import { VoiceGrid } from "./components/voice-grid";
import { WarmingScreen } from "./components/warming-screen";
import { useComposerState } from "./hooks/use-composer-state";
import { useHistory } from "./hooks/use-history";
import { usePlayerClock } from "./hooks/use-player-clock";
import { usePreview } from "./hooks/use-preview";
import { useApiKey, useMeta, useReady } from "./hooks/use-server-state";
import { useShortcuts } from "./hooks/use-shortcuts";
import { useSynthesis } from "./hooks/use-synthesis";
import type { HistoryEntry } from "./lib/history-store";
import { DEFAULT_SETTINGS, settingsFromMeta } from "./lib/settings";

const LEFT = "min-w-0 lg:col-start-1";

/** `inShell`: rendered inside AppShell, which already provides the header and the <main> landmark. */
export function PlaygroundPage({ inShell = false }: { inShell?: boolean }) {
  const Main = inShell ? "div" : "main";
  const { t } = useTranslation();
  const theme = useTheme();
  const meta = useMeta();
  const ready = useReady();
  const [storedKey, setApiKey] = useApiKey();
  // Inside the shell the visitor is signed in: /v1 accepts the same-origin session, so no key is asked for or sent.
  const apiKey = inShell ? null : storedKey;
  const keyRequired = meta.auth.required && !inShell;
  const defaults = useMemo(() => (meta.loaded ? settingsFromMeta(meta.defaults) : null), [meta.loaded, meta.defaults]);
  const { settings, setSettings, text, setText } = useComposerState(defaults);
  const history = useHistory();
  const [editing, setEditing] = useState(false);
  const [compareIds, setCompareIds] = useState<string[]>([]);
  const [keyFocus, setKeyFocus] = useState(0);

  const synth = useSynthesis({
    apiKey,
    onSaved: history.add,
    onNotReady: ready.refresh,
    onUnauthorized: () => setKeyFocus((n) => n + 1),
  });
  const { take } = synth;
  const clock = usePlayerClock(take?.player ?? null);
  const preview = usePreview(apiKey, () => toast.error(t("voices.previewFailed")));
  const patchSettings = useCallback((p: Partial<typeof settings>) => setSettings((s) => ({ ...s, ...p })), [setSettings]);

  const generate = useCallback(() => {
    if (synth.generating) return;
    if (!text.trim()) return void toast.error(t("errors.empty"));
    if (keyRequired && !apiKey) return void setKeyFocus((n) => n + 1);
    preview.stop();
    setEditing(false);
    void synth.generate(text, settings);
  }, [synth, text, settings, keyRequired, apiKey, preview, t]);

  const togglePlay = useCallback(() => {
    const player = take?.player;
    if (!player) return;
    void (clock.playing ? player.pause() : player.resume());
  }, [take, clock.playing]);

  const stop = useCallback(() => {
    if (synth.generating) {
      synth.stop();
      toast(t("toast.stopped"));
    } else if (clock.playing) void take?.player.pause();
  }, [synth, clock.playing, take, t]);

  useShortcuts({ generate, togglePlay, stop });

  const play = (entry: HistoryEntry) => {
    setText(entry.text);
    setEditing(false);
    void synth.load(entry);
  };
  const reuse = (entry: HistoryEntry) => {
    setText(entry.text);
    setSettings(entry.settings);
    toast.success(t("history.reused"));
  };
  const toggleCompare = (id: string) => setCompareIds((ids) => (ids.includes(id) ? ids.filter((i) => i !== id) : [...ids.slice(-1), id]));
  const compared = useMemo(
    () => compareIds.flatMap((id) => history.entries.find((e) => e.id === id) ?? []),
    [compareIds, history.entries],
  );
  const pair = compared.length === 2 ? (compared as [HistoryEntry, HistoryEntry]) : null;

  if (ready.state && !ready.state.ready) {
    return <WarmingScreen info={ready} apiKey={apiKey} />;
  }

  const transcript =
    take && take.chunks.length > 0 && !editing && take.text === text
      ? { text, chunks: take.chunks, clock, onSeek: (s: number) => take.player.seek(s) }
      : null;

  return (
    <>
      <a href="#composer-text" className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-lg focus:bg-card focus:px-3 focus:py-2">
        {t("app.skip")}
      </a>
      {!inShell && <AppHeader themePref={theme.pref} onTheme={theme.setPref} ready={ready.state?.ready ?? null} />}
      <Main className="mx-auto grid w-full max-w-7xl items-start gap-5 px-4 pb-32 sm:px-6 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)] lg:pb-10">
        {keyRequired && (
          <div className={LEFT}>
            <ApiKeyBar apiKey={apiKey} onChange={setApiKey} focusSignal={keyFocus} />
          </div>
        )}
        <div className={LEFT}>
          <Composer
            text={text}
            onText={setText}
            onSample={(sample, lang) => {
              setText(sample);
              setEditing(true);
              patchSettings({ lang });
            }}
            maxChars={meta.limits.maxInput}
            generating={synth.generating}
            status={<GenerationStatus phase={synth.phase} chunkCount={take?.chunks.length ?? 0} retryIn={synth.retryIn} />}
            onGenerate={generate}
            onStop={stop}
            firstRun={!take && history.entries.length === 0}
            transcript={transcript}
            onEdit={() => setEditing(true)}
            error={synth.error}
          />
        </div>
        {/* On phones the player sits right under the composer so the result is never below the fold. */}
        <div className="min-w-0 lg:sticky lg:top-4 lg:col-start-2 lg:row-span-4 lg:row-start-1">
          <PlayerCard
            take={take}
            phase={synth.phase}
            clock={clock}
            retryIn={synth.retryIn}
            themeKey={theme.resolved}
            text={text}
            settings={settings}
            authRequired={meta.auth.required}
            apiKey={apiKey}
            onToggle={togglePlay}
            onCancelRetry={synth.stop}
          />
        </div>
        <div className={LEFT}>
          <VoiceGrid voices={meta.voices} value={settings.voice} onChange={(voice) => patchSettings({ voice })} lang={settings.lang} preview={preview} mutePreviews={clock.playing || synth.generating} />
        </div>
        <div className={LEFT}>
          <FineTune settings={settings} onChange={patchSettings} langs={meta.langs} limits={meta.limits} defaults={defaults ?? DEFAULT_SETTINGS} />
        </div>
        <div className="min-w-0 space-y-5 lg:col-span-2">
          {pair && <ComparePanel entries={pair} themeKey={theme.resolved} onClose={() => setCompareIds([])} onPlayStart={() => void take?.player.pause()} />}
          <HistoryRail
            entries={history.entries}
            available={history.available}
            apiKey={apiKey}
            activeId={null}
            compareIds={compareIds}
            onPlay={play}
            onReuse={reuse}
            onRemove={(id) => (history.remove(id), setCompareIds((ids) => ids.filter((i) => i !== id)))}
            onToggleCompare={toggleCompare}
          />
          <p className="text-center text-xs text-muted-foreground">{t("app.notice")}</p>
        </div>
      </Main>
      <MobileBar>
        <GenerateButton generating={synth.generating} disabled={text.length > meta.limits.maxInput} onGenerate={generate} onStop={stop} className="flex-1 !py-3.5" />
        <MobileBar.Play enabled={!!take && clock.duration > 0} playing={clock.playing} ended={clock.ended} onToggle={togglePlay} />
      </MobileBar>
    </>
  );
}
