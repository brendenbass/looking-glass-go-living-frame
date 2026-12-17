/**
 * Runs the checks for one entry. The static checks are the same for every entry; the cat is
 * checked by the contract its module declares (`export const contractVersion = 3`; absent means
 * contract 2): contract 3 by `run3.ts`, contract 2 by `run2.ts` (the old checks, unchanged), so a
 * contract 2 entry is reported as such instead of being failed against contract 3.
 */
import { REVISION } from "three";
import { LAB_CONTRACT_VERSION, entryContractVersion, type EntryModule } from "../src/api";
import { LAB_VERSION } from "../src/protocol";
import { summarize, type CharacterReport, type CheckResult, type EntryReport } from "./report";
import { checkCat2 } from "./run2";
import { checkCat3 } from "./run3";
import { runStaticChecks } from "./static";

export { checkCat2, checkCat3 };

export interface EntryUnderTest {
  id: string;
  /** Absolute path of the entry folder, for the static checks. */
  dirAbs: string;
  load(): Promise<EntryModule>;
}

export async function runEntryChecks(entry: EntryUnderTest, options: { staticChecks?: boolean; typecheck?: boolean } = {}): Promise<EntryReport> {
  const entryChecks: CheckResult[] = [];
  let entryRecords: Record<string, number> = {};
  if (options.staticChecks !== false) {
    const st = runStaticChecks(entry.id, entry.dirAbs, { typecheck: options.typecheck });
    entryChecks.push(...st.checks);
    entryRecords = st.records;
  }
  let cat: CharacterReport = { provided: false, checks: [], records: {} };
  let mod: (Partial<EntryModule> & Record<string, unknown>) | null = null;
  let contract = 2;
  try {
    mod = (await entry.load()) as Partial<EntryModule> & Record<string, unknown>;
  } catch (error) {
    entryChecks.unshift({ id: "entry.exports", group: "entry", label: "exports createCat", status: "fail", value: `import failed: ${String(error)}` });
  }
  if (mod) {
    contract = entryContractVersion(mod);
    const factory = mod.createCat;
    const known = contract === 2 || contract === 3;
    entryChecks.unshift({
      id: "entry.contract",
      group: "entry",
      label: "contract version (export contractVersion)",
      status: known ? (contract === LAB_CONTRACT_VERSION ? "pass" : "info") : "fail",
      value: !known
        ? `contractVersion ${String(mod.contractVersion)} is not supported (2 or 3)`
        : contract === LAB_CONTRACT_VERSION
          ? `${contract}`
          : `${contract}: a contract 2 cat (sits or hovers on one spot), checked by the contract 2 rules`,
    });
    entryChecks.unshift({
      id: "entry.exports",
      group: "entry",
      label: "exports createCat",
      status: typeof factory === "function" ? "pass" : "fail",
      value: typeof factory === "function" ? "createCat" : "createCat missing or not a function",
    });
    if (typeof factory === "function" && known) {
      try {
        cat = contract === 3 ? checkCat3(factory) : checkCat2(factory);
      } catch (error) {
        cat = { provided: true, checks: [{ id: "char.error", group: "cat", label: "checks completed", status: "fail", value: `threw: ${String(error)}` }], records: {} };
      }
    }
  }
  return summarize({
    entry: entry.id,
    dir: entry.dirAbs,
    labVersion: LAB_VERSION,
    contractVersion: contract,
    benchContractVersion: LAB_CONTRACT_VERSION,
    three: REVISION,
    generatedAt: new Date().toISOString(),
    entryChecks,
    entryRecords,
    cat,
  });
}
