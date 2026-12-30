// adapted from RD src/preload/index.ts @ 36452d6
/** `window.rs` of the one window, exactly as src/shared/api.ts says. */
import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'
import type { RsApi } from '../shared/api'
import { CH, type Channel } from '../shared/channels'

const call =
  <A extends unknown[], R>(channel: Channel) =>
  (...args: A): Promise<R> =>
    ipcRenderer.invoke(channel, ...args)

const listen =
  <T>(channel: Channel) =>
  (cb: (payload: T) => void): (() => void) => {
    const listener = (_e: IpcRendererEvent, payload: T) => cb(payload)
    ipcRenderer.on(channel, listener)
    return () => ipcRenderer.removeListener(channel, listener)
  }

const api: RsApi = {
  app: {
    info: call(CH.appInfo),
    openLogs: call(CH.appOpenLogs),
    saveCsv: call(CH.appSaveCsv)
  },
  settings: {
    get: call(CH.settingsGet),
    set: call(CH.settingsSet),
    keep: call(CH.settingsKeep),
    onChange: listen(CH.settingsChanged)
  },
  helper: {
    status: call(CH.helperStatus),
    install: call(CH.helperInstall),
    remove: call(CH.helperRemove),
    onStatus: listen(CH.helperChanged)
  },
  updates: {
    status: call(CH.updatesStatus),
    check: call(CH.updatesCheck),
    download: call(CH.updatesDownload),
    install: call(CH.updatesInstall),
    onStatus: listen(CH.updatesChanged)
  },
  scan: {
    volumes: call(CH.scanVolumes),
    silent: call(CH.scanSilent),
    start: call(CH.scanStart),
    cancel: call(CH.scanCancel),
    progress: call(CH.scanProgress),
    onProgress: listen(CH.scanProgressChanged),
    list: call(CH.scanList),
    damaged: call(CH.scanDamaged),
    removeDamaged: call(CH.scanRemoveDamaged),
    remove: call(CH.scanRemove),
    overview: call(CH.scanOverview),
    children: call(CH.scanChildren),
    trail: call(CH.scanTrail),
    rows: call(CH.scanRows),
    map: call(CH.scanMap),
    largest: call(CH.scanLargest),
    crowds: call(CH.scanCrowds),
    search: call(CH.scanSearch),
    kinds: call(CH.scanKinds),
    usage: call(CH.scanUsage),
    across: call(CH.scanAcross),
    cloud: call(CH.scanCloud),
    names: call(CH.scanNames),
    growth: call(CH.scanGrowth),
    old: call(CH.scanOld),
    reveal: call(CH.scanReveal),
    keep: call(CH.scanKeep)
  },
  slow: {
    startup: call(CH.slowStartup),
    tasks: call(CH.slowTasks),
    services: call(CH.slowServices),
    addons: call(CH.slowAddons),
    processes: call(CH.slowProcesses),
    sensors: call(CH.slowSensors),
    facts: call(CH.slowFacts),
    boots: call(CH.slowBoots),
    impact: call(CH.slowImpact),
    delays: call(CH.slowDelays),
    diagnosis: call(CH.slowDiagnosis),
    troubles: call(CH.slowTroubles),
    disks: call(CH.slowDisks),
    openSettings: call(CH.slowOpenSettings),
    setStartup: call(CH.slowSetStartup),
    disableTask: call(CH.slowDisableTask),
    setService: call(CH.slowSetService),
    stopService: call(CH.slowStopService),
    setAddon: call(CH.slowSetAddon),
    openAddons: call(CH.slowOpenAddons),
    closeProcess: call(CH.slowCloseProcess),
    killProcess: call(CH.slowKillProcess),
    undo: call(CH.slowUndo),
    changes: call(CH.slowChanges),
    effect: call(CH.slowEffect),
    system: call(CH.slowSystem),
    setSystem: call(CH.slowSetSystem),
    tryRefresh: call(CH.slowTryRefresh),
    keepRefresh: call(CH.slowKeepRefresh),
    dropRefresh: call(CH.slowDropRefresh),
    bootRun: call(CH.slowBootRun),
    armBootRun: call(CH.slowArmBootRun),
    recorder: call(CH.slowRecorder),
    record: call(CH.slowRecord),
    mark: call(CH.slowMark),
    recordings: call(CH.slowRecordings),
    recording: call(CH.slowRecording),
    removeRecording: call(CH.slowRemoveRecording),
    onRecorder: listen(CH.slowRecorderChanged),
    onRecording: listen(CH.slowRecordingKept)
  },
  bin: {
    list: call(CH.binList),
    onChange: listen(CH.binChanged),
    put: call(CH.binPut),
    putMeasured: call(CH.binPutMeasured),
    restore: call(CH.binRestore),
    purge: call(CH.binPurge),
    erase: call(CH.binErase),
    eraseMeasured: call(CH.binEraseMeasured),
    onProgress: listen(CH.binProgress),
    stop: call(CH.binStop),
    journal: call(CH.binJournal)
  },
  doubles: {
    find: call(CH.doublesFind),
    stop: call(CH.doublesStop),
    progress: call(CH.doublesProgress),
    onProgress: listen(CH.doublesProgressChanged),
    last: call(CH.doublesLast),
    take: call(CH.doublesTake)
  },
  clean: {
    list: call(CH.cleanList),
    places: call(CH.cleanPlaces),
    measure: call(CH.cleanMeasure),
    run: call(CH.cleanRun),
    crowds: call(CH.cleanCrowds),
    onStep: listen(CH.cleanStep),
    close: call(CH.cleanClose)
  },
  files: {
    pickFolder: call(CH.filesPick),
    move: call(CH.filesMove),
    check: call(CH.filesCheck),
    stop: call(CH.filesStop),
    left: call(CH.filesLeft),
    putLeft: call(CH.filesPutLeft),
    free: call(CH.filesFree),
    onProgress: listen(CH.filesProgress)
  },
  programs: {
    list: call(CH.programsList),
    recount: call(CH.programsRecount),
    keep: call(CH.programsKeep),
    uninstall: call(CH.programsUninstall),
    leftovers: call(CH.programsLeftovers),
    stopWaiting: call(CH.programsStopWaiting),
    onStep: listen(CH.programsStep),
    uninstallMany: call(CH.programsUninstallMany),
    stopQueue: call(CH.programsStopQueue),
    skipInQueue: call(CH.programsSkipInQueue),
    queue: call(CH.programsQueue),
    onQueue: listen(CH.programsQueueChanged)
  }
}

contextBridge.exposeInMainWorld('rs', api)
