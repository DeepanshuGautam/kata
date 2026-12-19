export type KataStepStatus = 'pending' | 'running' | 'done' | 'skipped' | 'failed'

/** Countable work inside one step, such as issues fixed: drawn as `5/10 fixed` with a bar. */
export type KataProgress = { done: number; total: number; label?: string }

export type KataSeverity = 'high' | 'medium' | 'low' | 'major' | 'minor' | 'nit'

/** A review's decision on a pull request. */
export type KataVerdict = 'approve' | 'comment' | 'request changes'

/** One finding a step recorded (a review issue, a failing test, a TODO) and what became of it. */
export type KataIssue = {
  id: string
  title: string
  file?: string
  line?: number
  /** high, medium, low; or the review scale: major (blocks a merge), minor, nit. */
  severity?: KataSeverity
  status: 'open' | 'fixed' | 'skipped'
  /** The command id of the step that found it. */
  step?: string
}

export type KataStep = {
  command: string
  title: string
  status: KataStepStatus
  startedAt?: string
  finishedAt?: string
  /** One line on how the step ended. */
  note?: string
  /** One line on what the running step is doing now. */
  activity?: string
  progress?: KataProgress
  /** The mode this step came from when a mode ran another as a step, such as `release › check`. */
  via?: string
}

export type KataLastCommand = { command: string; title: string; finishedAt: string; status: KataStepStatus }

/** The run state file, `<project>/.kata/state.json`: written by the /kata skill, read by the mod. */
export type KataState = {
  version: 1
  mode: string
  modeName: string
  args: string
  /** `waiting`: the run handed its work to something outside it (CI, a reviewer) and resumes with `/kata resume`. */
  status: 'running' | 'paused' | 'waiting' | 'done' | 'stopped' | 'failed'
  /** What a `waiting` run waits for, one line. */
  waitingFor?: string
  /** The git branch the run started on. */
  branch?: string
  startedAt: string
  updatedAt: string
  current: number
  steps: KataStep[]
  lastCommand?: KataLastCommand
  scope?: string
  issues?: KataIssue[]
  /** Set by a review mode's verdict step. */
  verdict?: KataVerdict
}

/** A run parked in `.kata/parked/` while another run has the project: what the pane lists under Waiting. */
export type KataParkedRun = {
  file: string
  mode: string
  modeName: string
  status: KataState['status']
  branch?: string
  waitingFor?: string
  updatedAt: string
}

/** What the mod knows of the library: where it came from and what it offers as slash commands. */
export type KataLibraryInfo = {
  source: 'artifact' | 'drive' | 'cache' | 'bundled'
  /** The Google Drive snapshot the local copy came from, and who saved it, when the source is drive. */
  snapshot?: string
  snapshotBy?: string
  /** True when that snapshot carries this computer's own label (`driveLabel`), so the pane can say it was you. */
  snapshotMine?: boolean
  syncedAt?: string
  /** How many commands and modes come from the project's own `.claude/kata/library.json`. */
  fromProject?: number
  modes: { id: string; name: string; steps: number; slash?: string }[]
  commands: { id: string; title: string; gate: string; slash?: string }[]
}

declare module 'claude-code' {
  interface PluginState {
    kata: {
      run: KataState | null
      isBandHidden: boolean
      library: KataLibraryInfo | null
      branch: string | null
      /** Runs parked in `.kata/parked/`, newest first. */
      parked: KataParkedRun[]
      /** Minutes since the epoch, advanced by the mod's clock so elapsed times redraw. */
      minute: number
    }
  }
}
