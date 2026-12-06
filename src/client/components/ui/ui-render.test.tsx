import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import i18next from "../../i18n";
import { registeredStrings } from "../../i18n";
import { DataTable } from "../data-table";
import { Button } from "./button";
import { initialTableState } from "./data-table.logic";
import { FormField, Input } from "./field";
import { Pagination } from "./nav";
import { PasswordStrength } from "./password-strength";
import "./ui.strings";

const noop = () => {};

describe("server render smoke", () => {
  test("loading button is disabled, busy and cannot submit twice", () => {
    const html = renderToStaticMarkup(<Button loading>Save</Button>);
    expect(html).toContain("disabled");
    expect(html).toContain('aria-busy="true"');
    expect(html).toContain('type="button"');
  });

  test("FormField wires label, description and error to the control", () => {
    const html = renderToStaticMarkup(
      <FormField label="Email" description="Hint" error="Bad email" required>
        {(w) => <Input {...w} />}
      </FormField>,
    );
    expect(html).toMatch(/<label[^>]* for="([^"]+)"/);
    expect(html).toContain('aria-invalid="true"');
    const describedBy = /aria-describedby="([^"]+)"/.exec(html)?.[1] ?? "";
    expect(describedBy.split(" ")).toHaveLength(2);
    for (const id of describedBy.split(" ")) expect(html).toContain(`id="${id}"`);
  });

  test("pagination marks the current page and disables the edges", () => {
    const html = renderToStaticMarkup(<Pagination page={1} pageCount={3} onPageChange={noop} />);
    expect(html).toContain('aria-current="page"');
    expect(html).toMatch(/disabled=""[^>]*aria-label="Previous page"/);
  });

  test("password strength shows a text label", () => {
    expect(renderToStaticMarkup(<PasswordStrength password="correct-Horse-battery-9-staple" />)).toContain("Strong");
  });

  test("data table renders skeletons, error + retry, empty and rows", () => {
    const base = { columns: [{ id: "n", header: "Name", sortable: true, cell: (r: { n: string }) => r.n }], total: 1, state: initialTableState({ pageSize: 10 }), dispatch: noop, rowKey: (r: { n: string }) => r.n, caption: "People" };
    const loading = renderToStaticMarkup(<DataTable {...base} rows={undefined} loading />);
    expect(loading).toContain('aria-busy="true"');
    expect(loading).toContain('aria-sort="none"');
    expect(loading).toContain("ui-skeleton");
    const err = renderToStaticMarkup(<DataTable {...base} rows={undefined} error="Boom" onRetry={noop} />);
    expect(err).toContain('role="alert"');
    expect(err).toContain("Boom");
    expect(err).toContain("Try again");
    expect(renderToStaticMarkup(<DataTable {...base} rows={[]} total={0} empty={<b>Nothing yet</b>} />)).toContain("Nothing yet");
    expect(renderToStaticMarkup(<DataTable {...base} rows={[{ n: "Ana" }]} />)).toContain("Ana");
  });
});

describe("ui strings", () => {
  test("namespace is registered and translates in both locales", () => {
    expect(registeredStrings().has("ui")).toBe(true);
    expect(i18next.t("ui:nextPage", { lng: "en" })).toBe("Next page");
    expect(i18next.t("ui:nextPage", { lng: "id" })).toBe("Halaman berikutnya");
  });
});
