/**
 * Apps that come with Windows 11 and may be proposed for removal (D30): only those that the Store gives back for free and
 * that nothing else in Windows needs. What is not on this list has no such proposal – not „probably fine”.
 * Source: learn.microsoft.com/windows/application-management/overview-windows-apps („Provisioned apps”) and the pages of
 * these apps in the Store.
 */
export const BUILT_IN: Record<string, string> = {
  'Clipchamp.Clipchamp': 'Edytor filmów.',
  'Microsoft.BingNews': 'Wiadomości.',
  'Microsoft.BingWeather': 'Pogoda.',
  'Microsoft.GetHelp': 'Pomoc Microsoftu.',
  'Microsoft.Getstarted': 'Porady dla nowych użytkowników.',
  'Microsoft.MicrosoftOfficeHub': 'Strona startowa Microsoft 365. Word i Excel to osobne programy.',
  'Microsoft.MicrosoftSolitaireCollection': 'Pasjanse.',
  'Microsoft.MicrosoftStickyNotes': 'Karteczki. Notatki bez konta Microsoft znikną razem z aplikacją.',
  'Microsoft.OutlookForWindows': 'Nowy Outlook.',
  'Microsoft.People': 'Kontakty.',
  'Microsoft.PowerAutomateDesktop': 'Automatyzacja zadań.',
  'Microsoft.Todos': 'Lista zadań Microsoftu.',
  'Microsoft.WindowsAlarms': 'Zegar i minutnik.',
  'Microsoft.WindowsFeedbackHub': 'Zgłaszanie uwag do Microsoftu.',
  'Microsoft.WindowsMaps': 'Mapy.',
  'Microsoft.WindowsSoundRecorder': 'Rejestrator dźwięku. Nagrania zostają w Dokumentach.',
  'Microsoft.YourPhone': 'Łącze z telefonem.',
  'Microsoft.ZuneMusic': 'Odtwarzacz multimedialny.',
  'Microsoft.ZuneVideo': 'Filmy i TV.',
  MicrosoftTeams: 'Teams.'
}

/** `store:Microsoft.BingNews_8wekyb3d8bbwe` → is it on the list; the maker's mark in the family must be Microsoft's. */
export function builtInNote(id: string): string | null {
  const m = /^store:([A-Za-z0-9.-]+)_(8wekyb3d8bbwe|yxz26nhyzhsrt)$/.exec(id)
  return (m && BUILT_IN[m[1]!]) ?? null
}
