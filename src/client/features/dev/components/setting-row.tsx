import { Check, Eye, EyeOff, Lock, RotateCcw, Save, Undo2 } from "lucide-react";
import { useEffect, useId, useState, type ReactNode } from "react";
import { Badge, Button, Input, Select, Switch, cn } from "../../../components/ui";
import { ENUM_OPTIONS, isSettingDirty, settingBaseline, settingInputKind, sourceLabel } from "../dev.logic";
import { useDevT } from "../dev.strings";
import type { DevSetting } from "../dev.types";

interface Props {
  item: DevSetting;
  /** True after this key was saved in this visit with a restart-required change. */
  restartPending: boolean;
  onSave: (key: string, value: string) => Promise<void>;
  onReset: (item: DevSetting) => void;
  /** Reports whether the row has unsaved edits, for the page-level counter. */
  onDirty: (key: string, dirty: boolean) => void;
}

const SOURCE_VARIANT = { flag: "accent", env: "accent", envfile: "accent", autoenv: "accent", db: "success", default: "neutral" } as const;

/** One configuration key: description, type-aware control, source/lock badges, dirty tracking and per-row save. */
export function SettingRow({ item, restartPending, onSave, onReset, onDirty }: Props) {
  const tr = useDevT();
  const id = useId();
  const kind = settingInputKind(item);
  const readOnly = !item.editable;
  const baseline = settingBaseline(item);
  const [draft, setDraft] = useState(baseline);
  const [editingSecret, setEditingSecret] = useState(false);
  const [reveal, setReveal] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const dirty = !readOnly && isSettingDirty(item, draft);

  // The stored value changed (saved here, reset, or edited elsewhere): drop the draft so the row shows the truth.
  useEffect(() => {
    setDraft(baseline);
    setEditingSecret(false);
    setReveal(false);
  }, [baseline, item.value, item.source.kind]);
  useEffect(() => {
    onDirty(item.key, dirty);
    return () => onDirty(item.key, false);
  }, [item.key, dirty, onDirty]);

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      await onSave(item.key, draft);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setSaving(false);
    }
  };
  const discard = () => {
    setDraft(baseline);
    setEditingSecret(false);
    setError(null);
  };

  const hint = item.type === "list" ? tr("settings.listHint") : item.type === "map" ? tr("settings.mapHint") : null;
  const common = { id, "aria-describedby": `${id}-desc`, "aria-invalid": error ? (true as const) : undefined };
  const onEnter = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && dirty && !saving) void save();
  };

  let control: ReactNode;
  if (readOnly) {
    control = (
      <div className="flex items-center gap-2">
        <Lock className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        <Input {...common} readOnly value={item.value} aria-readonly="true" className="h-9 bg-secondary/40 font-mono text-[0.8rem] text-muted-foreground" />
      </div>
    );
  } else if (kind === "bool") {
    control = (
      <label className="flex w-fit items-center gap-3 text-sm">
        <Switch {...common} checked={draft === "true"} onCheckedChange={(v) => setDraft(String(v))} />
        <span className="font-medium">{draft === "true" ? tr("settings.on") : tr("settings.off")}</span>
      </label>
    );
  } else if (kind === "enum") {
    const options = (ENUM_OPTIONS[item.key] ?? []).map((v) => ({ value: v, label: v }));
    control = <Select {...common} value={draft} onValueChange={setDraft} options={options} className="h-9 max-w-xs" />;
  } else if (kind === "secret" && !editingSecret) {
    control = (
      <div className="flex items-center gap-3">
        <span className="font-mono text-sm tracking-widest text-muted-foreground" aria-label={tr("settings.secret")}>{item.value === "****" ? "••••••••" : ""}</span>
        <span className="text-sm text-muted-foreground">{item.value === "****" ? tr("settings.secretSet") : tr("settings.secretUnset")}</span>
        <Button variant="outline" size="sm" onClick={() => setEditingSecret(true)}>{tr("settings.secretChange")}</Button>
      </div>
    );
  } else if (kind === "secret") {
    control = (
      <div className="flex items-center gap-2">
        <Input {...common} autoFocus type={reveal ? "text" : "password"} autoComplete="new-password" spellCheck={false} value={draft} onChange={(e) => setDraft(e.target.value)} onKeyDown={onEnter} placeholder={tr("settings.secretPlaceholder")} className="h-9 max-w-md font-mono" />
        <Button variant="ghost" size="icon" className="size-9" aria-label={reveal ? tr("settings.hide") : tr("settings.reveal")} aria-pressed={reveal} onClick={() => setReveal((r) => !r)}>
          {reveal ? <EyeOff className="size-4" aria-hidden="true" /> : <Eye className="size-4" aria-hidden="true" />}
        </Button>
        <Button variant="ghost" size="sm" onClick={discard}>{tr("settings.secretCancel")}</Button>
      </div>
    );
  } else {
    control = (
      <Input
        {...common}
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={onEnter}
        inputMode={kind === "number" ? "numeric" : undefined}
        placeholder={tr("settings.valuePlaceholder")}
        spellCheck={false}
        className={cn("h-9 max-w-xl", kind === "number" ? "max-w-40 font-mono tabular-nums" : "font-mono text-[0.8rem]")}
      />
    );
  }

  return (
    <li className={cn("card grid gap-3 p-4 transition-colors", dirty && "border-primary/60")} data-setting={item.key}>
      <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1.5">
        <div className="min-w-0">
          <label htmlFor={id} className="block font-mono text-sm font-semibold break-all">{item.key}</label>
          <p className="font-mono text-[0.7rem] text-muted-foreground">{item.env}</p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {item.lockedBy ? (
            <Badge variant="accent"><Lock className="size-3" aria-hidden="true" />{tr("settings.locked", { source: sourceLabel(item.lockedBy) })}</Badge>
          ) : item.scope === "boot" ? (
            <Badge variant="neutral">{tr("settings.boot")}</Badge>
          ) : (
            <Badge variant={SOURCE_VARIANT[item.source.kind]}>{tr(`settings.source.${item.source.kind}`)}</Badge>
          )}
          {item.restartRequired && !restartPending && <Badge variant="neutral" className="border-dashed">{tr("settings.restart")}</Badge>}
          {restartPending && <Badge variant="danger"><RotateCcw className="size-3" aria-hidden="true" />{tr("settings.restartSaved")}</Badge>}
        </div>
      </div>
      <p id={`${id}-desc`} className="text-sm text-muted-foreground">
        {item.description}
        {item.lockedBy && <> {tr("settings.lockedHint")}</>}
        {!item.lockedBy && item.scope === "boot" && <> {tr("settings.bootHint")}</>}
        {hint && !readOnly && <span className="block text-xs">{hint}</span>}
      </p>
      {control}
      <p role="alert" className={cn("text-sm font-medium text-destructive", !error && "hidden")}>{error}</p>
      {(dirty || (item.source.kind === "db" && item.editable)) && (
        <div className="flex flex-wrap items-center gap-2">
          {dirty && (
            <>
              <Button variant="gradient" size="sm" loading={saving} onClick={() => void save()}>
                <Save className="size-3.5" aria-hidden="true" />
                {tr("settings.save")}
              </Button>
              <Button variant="ghost" size="sm" disabled={saving} onClick={discard}>
                <Undo2 className="size-3.5" aria-hidden="true" />
                {tr("settings.discard")}
              </Button>
            </>
          )}
          {!dirty && item.source.kind === "db" && item.editable && (
            <>
              <span className="inline-flex items-center gap-1 text-xs text-chart-2"><Check className="size-3.5" aria-hidden="true" />{tr("settings.saved")}</span>
              <Button variant="ghost" size="sm" onClick={() => onReset(item)}>
                <RotateCcw className="size-3.5" aria-hidden="true" />
                {tr("settings.reset")}
              </Button>
            </>
          )}
        </div>
      )}
    </li>
  );
}
