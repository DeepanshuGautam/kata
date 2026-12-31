// Types for drive-snapshot-core.mjs, which the Kata mod imports.
export type Library = { version?: number; commands: Record<string, any>; modes: Record<string, any>; [key: string]: unknown }
export type Snapshot = { kata: 'library-snapshot'; format: 1; sequence: number; savedAt: string; basedOn: string | null; libraryHash: string; savedBy?: string; library: Library }

export const NAME: RegExp
export function parseName(name: string): { sequence: number; time: string; random: string } | null
export function nextName(newest: string | null, date?: Date, random?: number): string
export function newestName(names: string[]): string | null
export function canonical(library: Library): string
export function sameItem(a: unknown, b: unknown, isMode: boolean): boolean
export function libraryProblems(lib: unknown): string[]
export function libraryOf(doc: unknown): Library
export function merge(base: Library, mine: Library, theirs: Library): { library: Library } | { conflicts: { kind: string; id: string | null; why: string }[] }
export function prunable(names: string[], keep?: number): string[]
export function folderId(value: string): string | null
export function snapshotShapeProblems(snap: unknown, name?: string): string[]
export function countChanges(before: Library | null | undefined, after: Library | null | undefined): { commands: number; modes: number }
export type CopyPlanPart = { add: string[]; replace: string[]; same: string[]; keep: string[] }
export function copyPlan(source: Library, dest: Library): { commands: CopyPlanPart; modes: CopyPlanPart }
/** Below 0 when `a` is older than `b`, 0 when equal, above 0 when newer; null when either is not X.Y.Z. */
export function compareVersions(a: unknown, b: unknown): number | null
