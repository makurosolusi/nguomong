import { zodResolver } from "@hookform/resolvers/zod";
import { Moon, Pencil, Sparkles, Sun, Trash2 } from "lucide-react";
import { useEffect, useMemo, useReducer, useState, type ReactNode } from "react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";
import { useTheme } from "../../lib/use-theme";
import { ConfirmDialog } from "../confirm-dialog";
import { DataTable, type Column } from "../data-table";
import { Toaster } from "../toaster";
import { Button } from "./button";
import { initialTableState, tableReducer } from "./data-table.logic";
import { Avatar, AvatarFallback, Badge, Card, CardContent, CardDescription, CardHeader, CardTitle, Separator, Skeleton } from "./display";
import { FormField, Input, RhfField, Textarea } from "./field";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger, Popover, PopoverContent, PopoverTrigger, Tabs, TabsContent, TabsList, TabsTrigger, Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "./menus";
import { Breadcrumb } from "./nav";
import { Dialog, DialogContent, DialogDescription, DialogTitle, Sheet, SheetContent, SheetDescription, SheetTitle, SheetTrigger } from "./overlays";
import { PasswordStrength } from "./password-strength";
import { Select } from "./select";
import { Checkbox, RadioGroup, RadioItem, Switch } from "./toggles";

// Dev-only page: copy is English literals on purpose; production screens pass translated labels.

interface Person {
  id: string;
  name: string;
  email: string;
  role: "user" | "admin";
}
const PEOPLE: Person[] = Array.from({ length: 47 }, (_, i) => ({
  id: `u${i + 1}`,
  name: ["Aurora", "Kai", "Mira", "Noor", "Sora", "Teo", "Vega"][i % 7] + ` ${i + 1}`,
  email: `person${i + 1}@example.com`,
  role: i % 5 === 0 ? "admin" : "user",
}));

/** Fake server: filters, sorts and slices PEOPLE after a short delay, like a real paged endpoint. */
function useFakePeople(state: ReturnType<typeof initialTableState>) {
  const [result, setResult] = useState<{ rows: Person[]; total: number } | undefined>();
  const [attempt, setAttempt] = useState(0);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    const timer = setTimeout(() => {
      if (state.search === "fail" && attempt === 0) return setError("The server said no (type anything else, or retry).");
      let rows = PEOPLE.filter((p) => `${p.name} ${p.email}`.toLowerCase().includes(state.search.toLowerCase()) && (!state.filters.role || p.role === state.filters.role));
      const s = state.sort;
      if (s) rows = [...rows].sort((a, b) => String(a[s.id as keyof Person]).localeCompare(String(b[s.id as keyof Person]), undefined, { numeric: true }) * (s.dir === "asc" ? 1 : -1));
      setError(null);
      setResult({ total: rows.length, rows: rows.slice((state.page - 1) * state.pageSize, state.page * state.pageSize) });
    }, 600);
    return () => clearTimeout(timer);
  }, [state, attempt]);
  return { ...result, error, retry: () => setAttempt((n) => n + 1), fetching: false };
}

const schema = z.object({
  email: z.email("Enter a valid email address"),
  password: z.string().min(8, "Use at least 8 characters"),
  bio: z.string().max(80, "Keep it under 80 characters").optional(),
});
type FormValues = z.infer<typeof schema>;

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="grid gap-4">
      <h2 className="font-display text-xl font-semibold">{title}</h2>
      {children}
    </section>
  );
}

function SignupForm() {
  const { control, handleSubmit, watch, formState } = useForm<FormValues>({ resolver: zodResolver(schema), defaultValues: { email: "", password: "", bio: "" }, mode: "onTouched" });
  const submit = async () => {
    await new Promise((r) => setTimeout(r, 900));
    toast.success("Account created", { description: "Submit stayed disabled while pending." });
  };
  return (
    <form onSubmit={(e) => void handleSubmit(submit)(e)} className="grid gap-4" noValidate>
      <RhfField control={control} name="email" label="Email" description="We never share it." required>
        {(w, f) => <Input type="email" autoComplete="email" {...w} {...f} />}
      </RhfField>
      <RhfField control={control} name="password" label="Password" required>
        {(w, f) => (
          <>
            <Input type="password" autoComplete="new-password" {...w} {...f} />
            <PasswordStrength password={watch("password")} />
          </>
        )}
      </RhfField>
      <RhfField control={control} name="bio" label="Bio" description="Optional">
        {(w, f) => <Textarea {...w} {...f} value={f.value ?? ""} />}
      </RhfField>
      <Button type="submit" variant="gradient" loading={formState.isSubmitting}>
        <Sparkles className="size-4" aria-hidden="true" />
        Create account
      </Button>
    </form>
  );
}

function TableDemo() {
  const [state, dispatch] = useReducer(tableReducer, undefined, () => initialTableState({ pageSize: 10 }));
  const [target, setTarget] = useState<Person | null>(null);
  const data = useFakePeople(state);
  const columns = useMemo<Column<Person>[]>(
    () => [
      {
        id: "name",
        header: "Name",
        sortable: true,
        cell: (p) => (
          <span className="flex items-center gap-3">
            <Avatar className="size-8">
              <AvatarFallback>{p.name.slice(0, 2)}</AvatarFallback>
            </Avatar>
            <span className="font-medium">{p.name}</span>
          </span>
        ),
      },
      { id: "email", header: "Email", sortable: true, cell: (p) => <span className="text-muted">{p.email}</span> },
      {
        id: "role",
        header: "Role",
        sortable: true,
        filter: { label: "Role", options: [{ value: "user", label: "User" }, { value: "admin", label: "Admin" }] },
        cell: (p) => <Badge variant={p.role === "admin" ? "accent" : "neutral"}>{p.role}</Badge>,
      },
    ],
    [],
  );
  return (
    <>
      <p className="text-sm text-muted">Try sorting, the role filter, a page size, or search “fail” for the error state, “zzz” for no results.</p>
      <DataTable
        columns={columns}
        rows={data.rows}
        total={data.total ?? 0}
        state={state}
        dispatch={dispatch}
        rowKey={(p) => p.id}
        loading={!data.rows && !data.error}
        error={data.error}
        onRetry={data.retry}
        caption="People"
        searchPlaceholder="Search people…"
        rowActionsLabel={(p) => `Actions for ${p.name}`}
        rowActions={(p) => [
          { label: "Edit", icon: <Pencil className="size-4" aria-hidden="true" />, onSelect: () => toast.info(`Edit ${p.name}`) },
          { label: "Delete", destructive: true, icon: <Trash2 className="size-4" aria-hidden="true" />, onSelect: () => setTarget(p) },
        ]}
      />
      <ConfirmDialog
        open={target !== null}
        onOpenChange={(o) => !o && setTarget(null)}
        title={`Delete ${target?.name ?? ""}?`}
        description="This cannot be undone. Type the email address to confirm."
        confirmLabel="Delete user"
        destructive
        typedConfirmation={target?.email ?? ""}
        onConfirm={async () => {
          await new Promise((r) => setTimeout(r, 700));
          toast.success(`${target?.name} deleted`);
        }}
      />
    </>
  );
}

/** Every primitive on one page for visual QA; mount it at /dev/ui (not routed by this package). */
export function UiGallery() {
  const { resolved, setPref } = useTheme();
  const [dialog, setDialog] = useState(false);
  const [plan, setPlan] = useState("pro");
  return (
    <TooltipProvider delayDuration={150}>
      <main className="mx-auto grid max-w-5xl gap-10 px-4 py-10">
        <header className="flex flex-wrap items-center justify-between gap-4">
          <div className="grid gap-2">
            <Breadcrumb items={[{ label: "Dev", href: "#" }, { label: "UI kit" }]} />
            <h1 className="bg-[image:var(--grad)] bg-clip-text font-display text-4xl font-bold text-transparent">UI kit</h1>
          </div>
          <Button variant="outline" onClick={() => setPref(resolved === "dark" ? "light" : "dark")} aria-label="Toggle theme">
            {resolved === "dark" ? <Sun className="size-4" aria-hidden="true" /> : <Moon className="size-4" aria-hidden="true" />}
            {resolved === "dark" ? "Light" : "Dark"}
          </Button>
        </header>

        <Section title="Buttons & badges">
          <div className="flex flex-wrap items-center gap-3">
            <Button variant="gradient">Gradient</Button>
            <Button>Secondary</Button>
            <Button variant="outline">Outline</Button>
            <Button variant="ghost">Ghost</Button>
            <Button variant="destructive">Destructive</Button>
            <Button variant="link">Link</Button>
            <Button variant="gradient" loading>Saving</Button>
            <Button size="sm">Small</Button>
            <Button size="lg" variant="gradient">Large</Button>
            <Button disabled>Disabled</Button>
          </div>
          <div className="flex flex-wrap gap-2">
            <Badge>Neutral</Badge>
            <Badge variant="accent">Accent</Badge>
            <Badge variant="success">Success</Badge>
            <Badge variant="danger">Danger</Badge>
          </div>
        </Section>

        <Section title="Form">
          <div className="grid gap-6 md:grid-cols-2">
            <Card><CardContent><SignupForm /></CardContent></Card>
            <Card>
              <CardContent className="grid gap-5">
                <FormField label="Plan">{(w) => <Select {...w} value={plan} onValueChange={setPlan} options={[{ value: "free", label: "Free" }, { value: "pro", label: "Pro" }, { value: "team", label: "Team" }]} />}</FormField>
                <label className="flex items-center gap-3 text-sm"><Checkbox defaultChecked /> Email me product news</label>
                <label className="flex items-center gap-3 text-sm"><Switch defaultChecked /> Streaming</label>
                <RadioGroup defaultValue="wav" aria-label="Format">
                  {["wav", "mp3", "opus"].map((f) => (
                    <label key={f} className="flex items-center gap-3 text-sm uppercase"><RadioItem value={f} /> {f}</label>
                  ))}
                </RadioGroup>
              </CardContent>
            </Card>
          </div>
        </Section>

        <Section title="Overlays & menus">
          <div className="flex flex-wrap items-center gap-3">
            <Button onClick={() => setDialog(true)}>Dialog</Button>
            <Sheet>
              <SheetTrigger asChild><Button>Sheet</Button></SheetTrigger>
              <SheetContent>
                <SheetTitle>Navigation</SheetTitle>
                <SheetDescription>A drawer for mobile menus and filters.</SheetDescription>
                <Separator />
                <Skeleton className="h-8" /><Skeleton className="h-8 w-2/3" />
              </SheetContent>
            </Sheet>
            <DropdownMenu>
              <DropdownMenuTrigger asChild><Button>Menu</Button></DropdownMenuTrigger>
              <DropdownMenuContent>
                <DropdownMenuItem>Profile</DropdownMenuItem>
                <DropdownMenuItem destructive>Sign out</DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
            <Popover>
              <PopoverTrigger asChild><Button>Popover</Button></PopoverTrigger>
              <PopoverContent>Popovers hold small forms or detail.</PopoverContent>
            </Popover>
            <Tooltip>
              <TooltipTrigger asChild><Button variant="ghost">Hover or focus me</Button></TooltipTrigger>
              <TooltipContent>Tooltips explain in one line.</TooltipContent>
            </Tooltip>
            <Button onClick={() => toast("Hello", { description: "Toasts follow the theme." })}>Toast</Button>
          </div>
          <Dialog open={dialog} onOpenChange={setDialog}>
            <DialogContent>
              <DialogTitle>Rename voice</DialogTitle>
              <DialogDescription>Focus is trapped here; Esc closes.</DialogDescription>
              <FormField label="Name">{(w) => <Input {...w} defaultValue="Aurora" />}</FormField>
              <div className="flex justify-end"><Button variant="gradient" onClick={() => setDialog(false)}>Save</Button></div>
            </DialogContent>
          </Dialog>
        </Section>

        <Section title="Tabs, cards, loading">
          <Tabs defaultValue="a">
            <TabsList><TabsTrigger value="a">Overview</TabsTrigger><TabsTrigger value="b">Usage</TabsTrigger></TabsList>
            <TabsContent value="a">
              <Card>
                <CardHeader><CardTitle>Overview</CardTitle><CardDescription>Cards group related content.</CardDescription></CardHeader>
                <CardContent className="grid gap-2"><Skeleton className="w-full" /><Skeleton className="w-2/3" /></CardContent>
              </Card>
            </TabsContent>
            <TabsContent value="b">Usage content.</TabsContent>
          </Tabs>
        </Section>

        <Section title="Data table"><TableDemo /></Section>
      </main>
      <Toaster />
    </TooltipProvider>
  );
}
