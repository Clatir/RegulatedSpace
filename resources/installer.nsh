; adapted from RD resources/installer.nsh @ 36452d6
; The installer's own steps, included by electron-builder (nsis.include). One click, only for this user, without choosing
; a folder; it never asks for administrator rights. The service of the helper is not its business, with one exception:
; the uninstaller has it removed, through Windows' consent.

!include "LogicLib.nsh"
; electron-builder declares these only without customCheckAppRunning – this file brings its own.
!include "getProcessInfo.nsh"
Var pid
; PowerShell for the steps of the close: "?" not known yet, "1" = a step of ours answered with its own code, "0" = it did
; not (every step by tasklist and taskkill then).
Var rsPs
; PSModulePath of the installer, given back after each PowerShell step (which runs with Windows PowerShell's own paths).
Var rsModules

!define RS_SERVICE_KEY "SYSTEM\CurrentControlSet\Services\RegulatedSpaceHelper"
; Under ProgramData, as Names.Folder of the helper.
!define RS_HELPER_FOLDER "RegulatedSpace"
; The app's own copy, as the app itself uses it: the helper's folder in Program Files has none, and a program could not
; remove the folder it runs from.
!define RS_HELPER_SETUP "$INSTDIR\resources\helper\rs-setup.exe"

; How long the app has to end by its own way out once it is asked to; the kill comes only after it. The close ends as soon
; as the processes do.
!define RS_CLOSE_WAIT_MS 15000

; The PowerShell of the search, the close and the kill (tests/unit/installer-nsh.test.ts runs it on Windows). Its text has
; only single quotes and no backticks – it goes into a backtick string and a command line – and every $ is $$ (one $ for
; NSIS). The values come from the environment (rsSetupEnv), never pasted into the text: an apostrophe in a folder cannot
; break it. Only Windows' own modules: at its first command PowerShell reads every module it finds, and a computer with many
; of them made each step take over half a minute. $$u: every process under the installation (the folder with its backslash) but this installer.
!define RS_PS_UNDER "$$env:PSModulePath = $$PSHOME + '\Modules'; $$d = $$env:RS_SETUP_INSTDIR.TrimEnd('\') + '\'; \
  $$u = @(Get-CimInstance Win32_Process -ErrorAction Stop | Where-Object { $$_.ProcessId -ne [int]$$env:RS_SETUP_SELF -and $$_.ExecutablePath -and $$_.ExecutablePath.StartsWith($$d, [StringComparison]::OrdinalIgnoreCase) });"
; Find: exit 0 = something of the installation runs (the app, its agent), 1 = nothing, 2 = the search failed (never
; „nothing”). electron-builder's FIND_PROCESS misses a single process – a lone CimInstance has no .Count in Windows
; PowerShell 5.1; @(…) counts it.
!define RS_PS_FIND "try { ${RS_PS_UNDER} if ($$u.Count -gt 0) { exit 0 } else { exit 1 } } catch { exit 2 }"
; Close: taskkill without /F – a WM_CLOSE to the window of the app's main process (not its --type= children, which end with
; it, as the agent does). One WM_CLOSE goes to one window only, so the app is asked again every 3 s while it runs (its name
; checked: never another process that took its PID). Up to RS_SETUP_WAIT_MS for every process; exit 0 = none is left,
; 1 = some is, 2 = the step failed.
!define RS_PS_CLOSE "try { ${RS_PS_UNDER} \
  $$w = [Diagnostics.Stopwatch]::StartNew(); $$e = $$d + $$env:RS_SETUP_EXE; $$t = [int]$$env:RS_SETUP_WAIT_MS; \
  $$k = [IO.Path]::GetFileNameWithoutExtension($$env:RS_SETUP_EXE); \
  $$m = @($$u | Where-Object { $$_.ExecutablePath -ieq $$e -and $$_.CommandLine -notlike '* --type=*' } | ForEach-Object { Get-Process -Id $$_.ProcessId -ErrorAction SilentlyContinue }); \
  $$ask = { foreach ($$x in $$m) { if ($$x -and -not $$x.HasExited -and $$x.ProcessName -ieq $$k) { & ($$env:SystemRoot + '\System32\taskkill.exe') /PID $$x.Id | Out-Null } } }; \
  & $$ask; \
  foreach ($$p in $$u) { \
    $$h = Get-Process -Id $$p.ProcessId -ErrorAction SilentlyContinue; \
    while ($$h -and -not $$h.HasExited) { \
      $$l = $$t - $$w.ElapsedMilliseconds; if ($$l -lt 1) { exit 1 }; \
      if ($$h.WaitForExit([int][Math]::Min($$l, 3000))) { break }; \
      & $$ask \
    } \
  }; \
  exit 0 \
} catch { exit 2 }"
; Kill: what is left after the close, never this installer.
!define RS_PS_KILL "try { ${RS_PS_UNDER} foreach ($$p in $$u) { Stop-Process -Id $$p.ProcessId -Force -ErrorAction SilentlyContinue }; exit 0 } catch { exit 1 }"

!macro rsSetupEnv
  ; Windows PowerShell with its own module paths (as started from Explorer), never those of a PowerShell 7 it came from.
  ReadEnvStr $rsModules PSModulePath
  System::Call 'kernel32::SetEnvironmentVariable(t "PSModulePath", p 0)'
  System::Call 'kernel32::SetEnvironmentVariable(t "RS_SETUP_INSTDIR", t "$INSTDIR")'
  System::Call 'kernel32::SetEnvironmentVariable(t "RS_SETUP_SELF", t "$pid")'
  System::Call 'kernel32::SetEnvironmentVariable(t "RS_SETUP_EXE", t "${APP_EXECUTABLE_FILENAME}")'
  System::Call 'kernel32::SetEnvironmentVariable(t "RS_SETUP_WAIT_MS", t "${RS_CLOSE_WAIT_MS}")'
!macroend

; The app the installer starts at its end never inherits them.
!macro rsClearEnv
  System::Call 'kernel32::SetEnvironmentVariable(t "RS_SETUP_INSTDIR", p 0)'
  System::Call 'kernel32::SetEnvironmentVariable(t "RS_SETUP_SELF", p 0)'
  System::Call 'kernel32::SetEnvironmentVariable(t "RS_SETUP_EXE", p 0)'
  System::Call 'kernel32::SetEnvironmentVariable(t "RS_SETUP_WAIT_MS", p 0)'
  ${if} $rsModules != ""
    System::Call 'kernel32::SetEnvironmentVariable(t "PSModulePath", t "$rsModules")'
  ${endIf}
!macroend

; _RETURN: "0" = something of the installation runs, "1" = nothing (compared as exact text, S==). An unsure answer – the
; search failed, "timeout", "error" – is asked of tasklist (the app's name); unsure again counts as running: never files
; copied under a running app. The first unsure answer turns PowerShell off for the rest, a sure one turns it on.
!macro rsFindProcess _RETURN
  StrCpy ${_RETURN} 2
  ${if} $rsPs S!= "0"
    !insertmacro rsSetupEnv
    nsExec::Exec /TIMEOUT=60000 `"$PowerShellPath" -NoProfile -NonInteractive -C "${RS_PS_FIND}"`
    Pop ${_RETURN}
    !insertmacro rsClearEnv
  ${endIf}
  ${if} ${_RETURN} S!= "0"
  ${andIf} ${_RETURN} S!= "1"
    ${if} $rsPs S== "?"
      StrCpy $rsPs 0
    ${endIf}
    nsExec::Exec /TIMEOUT=60000 `"$CmdPath" /C tasklist /FI "USERNAME eq %USERNAME%" /FI "IMAGENAME eq ${APP_EXECUTABLE_FILENAME}" /FO CSV /NH | "$SYSDIR\findstr.exe" /B /I /C:"\"${APP_EXECUTABLE_FILENAME}\""`
    Pop ${_RETURN}
    ${if} ${_RETURN} S!= "1"
      StrCpy ${_RETURN} 0
    ${endIf}
  ${else}
    StrCpy $rsPs 1
  ${endIf}
!macroend

; The app is asked to end and given RS_CLOSE_WAIT_MS (electron-builder's own first step is Stop-Process, a kill). Gone
; sooner, nothing waits longer.
!macro rsCloseApp
  Push $R2
  Push $R4
  ${if} $rsPs S== "1"
    !insertmacro rsSetupEnv
    nsExec::Exec /TIMEOUT=60000 `"$PowerShellPath" -NoProfile -NonInteractive -C "${RS_PS_CLOSE}"`
    Pop $R4
    !insertmacro rsClearEnv
  ${else}
    StrCpy $R2 0
    ${do}
      IntOp $R4 $R2 % 3000
      ${if} $R4 = 0
        nsExec::Exec `"$CmdPath" /C taskkill /IM "${APP_EXECUTABLE_FILENAME}" /FI "PID ne $pid" /FI "USERNAME eq %USERNAME%"`
        Pop $R4
      ${endIf}
      !insertmacro rsFindProcess $R4
      ${if} $R4 S== "1"
      ${orIf} $R2 >= ${RS_CLOSE_WAIT_MS}
        ${exitDo}
      ${endIf}
      Sleep 250
      IntOp $R2 $R2 + 250
    ${loop}
  ${endIf}
  Pop $R4
  Pop $R2
!macroend

; The kill of what is left; without PowerShell taskkill /F by the app's name, never this installer.
!macro rsKillProcess
  Push $0
  ${if} $rsPs S== "1"
    !insertmacro rsSetupEnv
    nsExec::Exec /TIMEOUT=60000 `"$PowerShellPath" -NoProfile -NonInteractive -C "${RS_PS_KILL}"`
    Pop $0
    !insertmacro rsClearEnv
  ${else}
    nsExec::Exec /TIMEOUT=60000 `"$CmdPath" /C taskkill /F /IM "${APP_EXECUTABLE_FILENAME}" /FI "PID ne $pid" /FI "USERNAME eq %USERNAME%"`
    Pop $0
  ${endIf}
  Pop $0
!macroend

!macro customCheckAppRunning
  StrCpy $rsPs "?"
  ${GetProcessInfo} 0 $pid $1 $2 $3 $4
  ${if} $3 != "${APP_EXECUTABLE_FILENAME}"
    ${if} ${isUpdated}
      ; „Zainstaluj” in the app: it is ending by itself.
      Sleep 300
    ${endIf}
    !insertmacro rsFindProcess $R0
    ${if} $R0 S!= "1"
      ${ifNot} ${isUpdated}
        MessageBox MB_OKCANCEL|MB_ICONEXCLAMATION "$(appRunning)" /SD IDOK IDOK rsStopApp
        Quit
      ${endIf}
      rsStopApp:
      DetailPrint "$(appClosing)"
      !insertmacro rsCloseApp
      StrCpy $R1 0
      rsWaitLoop:
        IntOp $R1 $R1 + 1
        !insertmacro rsFindProcess $R0
        ${if} $R0 S== "1"
          Goto rsNotRunning
        ${endIf}
        ${ifNot} ${isUpdated}
        ${andIf} $R1 = 1
          ; Still there after the request: „Zostań” was chosen in the app, or it hangs. Whoever started the installer by hand
          ; decides; a silent one has nobody to ask.
          MessageBox MB_YESNO|MB_ICONEXCLAMATION|MB_DEFBUTTON2 "RegulatedSpace nadal działa. Zakończyć go teraz? To, co właśnie robi (na przykład skan), zostanie przerwane.$\r$\n$\r$\n„Nie” kończy instalację i niczego nie zmienia." /SD IDYES IDYES rsEndApp
          Quit
        ${endIf}
        rsEndApp:
        !insertmacro rsKillProcess
        !insertmacro rsFindProcess $R0
        ${if} $R0 S== "1"
          Goto rsNotRunning
        ${endIf}
        Sleep 2000
        ${if} $R1 > 1
          MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION "$(appCannotBeClosed)" /SD IDCANCEL IDRETRY rsWaitLoop
          Quit
        ${endIf}
        Goto rsWaitLoop
      rsNotRunning:
    ${endIf}
  ${endIf}
!macroend

; The result of the old version's uninstall, as electron-builder's own check – except its message box has a default for
; the silent mode: without /SD a silent installer showed it and waited for a click.
!macro customUnInstallCheck
  IfErrors 0 +3
    DetailPrint `Uninstall was not successful. Not able to launch uninstaller!`
    Return
  ${if} $R0 != 0
    MessageBox MB_OK|MB_ICONEXCLAMATION "$(uninstallFailed): $R0" /SD IDOK
    DetailPrint `Uninstall was not successful. Uninstaller error code: $R0.`
    SetErrorLevel 2
    Quit
  ${endIf}
!macroend

!macro customInstall
  ; The installation's marker: only the installed exe is the production identity.
  ; Without it the app would start as the development one: empty settings, no updates. An antivirus may hold a new folder
  ; for a moment, hence the tries.
  Push $0
  Push $1
  StrCpy $1 0
  ${do}
    ClearErrors
    FileOpen $0 "$INSTDIR\resources\rs-installed" w
    ${ifNot} ${Errors}
      FileWrite $0 "${VERSION}$\n"
      FileClose $0
      ; Inside the first check: reading the flag clears it, so a check after it would take a failed open for a success.
      ${ifNot} ${Errors}
        ${exitDo}
      ${endIf}
    ${endIf}
    IntOp $1 $1 + 1
    ${if} $1 >= 20
      ; The shortcuts are there already: better one that opens nothing than one that opens the app as somebody else.
      Delete "$INSTDIR\${APP_EXECUTABLE_FILENAME}"
      MessageBox MB_OK|MB_ICONSTOP "Instalacja nie została dokończona, bo Windows nie pozwolił zapisać pliku:$\r$\n$INSTDIR\resources\rs-installed$\r$\n$\r$\nSprawdź, czy na dysku jest wolne miejsce i czy pliku nie blokuje program antywirusowy, a potem uruchom instalator jeszcze raz. Twoje ustawienia i wyniki skanów zostają." /SD IDOK
      SetErrorLevel 2
      Quit
    ${endIf}
    Sleep 250
  ${loop}
  Pop $1
  Pop $0
  ; electron-builder keeps a copy of the whole installer for the differential updates of electron-updater, which this app
  ; does not use: about 100 MB nobody would ever read.
  !ifdef APP_INSTALLER_STORE_FILE
    Push $R5
    Delete "$LOCALAPPDATA\${APP_INSTALLER_STORE_FILE}"
    ${StdUtils.GetParentPath} $R5 "$LOCALAPPDATA\${APP_INSTALLER_STORE_FILE}"
    RMDir "$R5"
    Pop $R5
  !endif
!macroend

; _RETURN: the fixed disks where something lies in the quarantine („C:, D:”), "" = none. The helper removes its folder with the
; last thing in it, so the name alone is the answer: what is inside only administrators can see.
!macro rsQuarantine _RETURN
  Push $R7
  Push $R8
  Push $R9
  StrCpy ${_RETURN} ""
  ${For} $R8 65 90
    IntFmt $R9 "%c" $R8
    System::Call 'kernel32::GetDriveType(t "$R9:\") i .R7'
    ${if} $R7 = 3
      ; The second one is the quarantine of a share that is this very disk.
      ${if} ${FileExists} "$R9:\$$RegulatedSpace.Quarantine"
      ${orIf} ${FileExists} "$R9:\$$RegulatedSpace.Quarantine.siec"
        ${if} ${_RETURN} != ""
          StrCpy ${_RETURN} "${_RETURN}, "
        ${endIf}
        StrCpy ${_RETURN} "${_RETURN}$R9:"
      ${endIf}
    ${endIf}
  ${Next}
  ClearErrors
  Pop $R9
  Pop $R8
  Pop $R7
!macroend

; _RETURN: the network disks where something was left in the quarantine („ na dysku sieciowym Z:”), "" = none. The program writes
; them down in its data, one on a line (src/main/quarantine/netBooks.ts): asked here, a server that is off could answer after minutes.
!macro rsNetQuarantine _RETURN
  Push $R5
  Push $R6
  Push $R7
  Push $R8
  Push $R9
  StrCpy ${_RETURN} ""
  StrCpy $R5 0
  StrCpy $R6 ""
  ClearErrors
  FileOpen $R7 "$APPDATA\RegulatedSpace\net-bins.json" r
  ${ifNot} ${Errors}
    ${do}
      FileRead $R7 $R8
      ${if} ${Errors}
        ${exitDo}
      ${endIf}
      StrCpy $R9 $R8 11
      ${if} $R9 == '{"letter":"'
        StrCpy $R9 $R8 1 11
        ${if} $R9 == '"'
          StrCpy $R9 "bez litery"
        ${else}
          StrCpy $R9 "$R9:"
        ${endIf}
        ${if} $R6 != ""
          StrCpy $R6 "$R6, "
        ${endIf}
        StrCpy $R6 "$R6$R9"
        IntOp $R5 $R5 + 1
      ${endIf}
    ${loop}
    FileClose $R7
  ${endIf}
  ${if} $R5 = 1
    StrCpy ${_RETURN} " na dysku sieciowym $R6"
  ${elseIf} $R5 > 1
    StrCpy ${_RETURN} " na dyskach sieciowych $R6"
  ${endIf}
  ClearErrors
  Pop $R9
  Pop $R8
  Pop $R7
  Pop $R6
  Pop $R5
!macroend

; _RETURN: the first variable in this key of the account that loads foreign code into .NET programs, as AccountTraps of the
; helper knows them. Not only up to the first empty answer: the name of the key's default value is empty too.
!macro rsTrapIn _RETURN _KEY
  ${For} $R8 0 999
    ${if} ${_RETURN} != ""
      ${ExitFor}
    ${endIf}
    EnumRegValue $R9 HKCU "${_KEY}" $R8
    StrCpy $R6 $R9 4
    StrCpy $R7 $R9 8
    ${if} $R6 == "COR_"
    ${orIf} $R7 == "COMPLUS_"
    ${orIf} $R9 == "DEVPATH"
    ${orIf} $R9 == "WINDIR"
    ${orIf} $R9 == "SYSTEMROOT"
    ${orIf} $R9 == "SYSTEMDRIVE"
      StrCpy ${_RETURN} $R9
    ${endIf}
    StrCpy $R7 $R9 18
    ${if} $R7 == "APPDOMAIN_MANAGER_"
      StrCpy ${_RETURN} $R9
    ${endIf}
  ${Next}
!macroend

; _RETURN: such a variable anywhere in the account, "" = none.
!macro rsTrap _RETURN
  Push $R6
  Push $R7
  Push $R8
  Push $R9
  StrCpy ${_RETURN} ""
  !insertmacro rsTrapIn ${_RETURN} "Environment"
  !insertmacro rsTrapIn ${_RETURN} "Volatile Environment"
  ClearErrors
  Pop $R9
  Pop $R8
  Pop $R7
  Pop $R6
!macroend

; Before anything is removed: without the app nobody can put the files of the quarantine back or remove them.
!macro customUnInit
  ${ifNot} ${isUpdated}
    Push $R1
    Push $R2
    Push $R3
    ${GetParameters} $R1
    ${GetOptions} $R1 "/S" $R2
    ${if} ${Errors}
      !insertmacro rsQuarantine $R2
      !insertmacro rsNetQuarantine $R3
      ${if} $R2 != ""
      ${andIf} $R3 != ""
        StrCpy $R3 ", także$R3"
      ${endIf}
      ${if} $R2 != ""
      ${orIf} $R3 != ""
        ; Without /SD: a one-click uninstaller is silent by now also when you started it by hand, and /SD would answer for you.
        MessageBox MB_YESNO|MB_ICONEXCLAMATION|MB_DEFBUTTON2 "W kwarantannie leżą pliki$R3. Bez programu nie da się ich przywrócić ani usunąć. Najpierw przywróć je albo usuń na ekranie „Kwarantanna”. Mimo to odinstalować program?" IDYES rsUninstallAnyway
        Quit
        rsUninstallAnyway:
      ${endIf}
    ${endIf}
    ClearErrors
    Pop $R3
    Pop $R2
    Pop $R1
  ${endIf}
!macroend

!macro customUnInstall
  ; An update never touches the helper: the new version of the app asks for it, and only when the helper itself changed.
  ${ifNot} ${isUpdated}
    RMDir /r "$APPDATA\RegulatedSpace\updates"
    Push $R0
    Push $R1
    Push $R2
    ; The agent's list of copies that are being moved stays as an empty file. One with something in it says where a copy
    ; that was never finished lies, so that one is left for whoever installs the program again.
    ClearErrors
    FileOpen $R1 "$LOCALAPPDATA\RegulatedSpace\move.json" r
    ${ifNot} ${Errors}
      FileSeek $R1 0 END $R2
      FileClose $R1
      ${if} $R2 == "0"
        Delete "$LOCALAPPDATA\RegulatedSpace\move.json"
        RMDir "$LOCALAPPDATA\RegulatedSpace"
      ${endIf}
    ${endIf}
    ClearErrors
    ReadRegStr $R0 HKLM "${RS_SERVICE_KEY}" "ImagePath"
    ${if} $R0 != ""
      ; With such a variable the consent would give the rights to whoever wrote it. The agent looks for it too, but here there is
      ; no agent any more.
      !insertmacro rsTrap $R1
      ; Not with the app's folder as the working folder of a program with administrator rights.
      ${if} $R1 == ""
      ${andIf} ${FileExists} "${RS_HELPER_SETUP}"
        SetOutPath "$SYSDIR"
        ClearErrors
        ExecShellWait "runas" "${RS_HELPER_SETUP}" "remove" SW_SHOWNORMAL
        ClearErrors
        SetOutPath "$INSTDIR"
      ${endIf}
      ; Whether it is gone decides, not a code: consent may have been refused, or the setup may have failed. Windows drops
      ; the service a moment after its last handle is closed.
      StrCpy $R1 0
      ${do}
        ReadRegStr $R0 HKLM "${RS_SERVICE_KEY}" "ImagePath"
        ${if} $R0 == ""
        ${orIf} $R1 >= 20
          ${exitDo}
        ${endIf}
        Sleep 500
        IntOp $R1 $R1 + 1
      ${loop}
      ClearErrors
      ${if} $R0 != ""
        DetailPrint "Pomocnik RegulatedSpace zostaje na komputerze."
        ; A one-click uninstaller works in the silent mode also when you started it by hand: only /S means nobody looks.
        ${GetParameters} $R1
        ${GetOptions} $R1 "/S" $R2
        ${if} ${Errors}
          !insertmacro rsQuarantine $R2
          ; Again: rs-setup refuses too, when it came while the consent window waited.
          !insertmacro rsTrap $R1
          ${if} $R1 != ""
            MessageBox MB_OK|MB_ICONEXCLAMATION "Program zostanie odinstalowany, ale jego pomocnik (usługa Windowsa RegulatedSpaceHelper) zostaje na komputerze razem z tym, co leży w kwarantannie. Zmienna środowiskowa $R1 tego konta wstrzykuje obcy kod do programów .NET, także tych z uprawnieniami administratora, więc pomocnika nie można teraz bezpiecznie usunąć.$\r$\n$\r$\nJeśli nie wiesz, skąd się wzięła, sprawdź komputer antywirusem. Usuń ją (Ustawienia → Zmienne środowiskowe konta), zainstaluj program ponownie i wybierz w ustawieniach „Usuń pomocnika”."
          ${elseIf} $R2 != ""
            MessageBox MB_OK|MB_ICONINFORMATION "Program zostanie odinstalowany, ale w kwarantannie leżą pliki (dysk $R2) i nadal tam będą. Zostaje też pomocnik (usługa Windowsa RegulatedSpaceHelper), bo tylko on potrafi je przywrócić.$\r$\n$\r$\nŻeby je przywrócić albo usunąć, zainstaluj program ponownie i otwórz ekran „Kwarantanna”."
          ${else}
            MessageBox MB_OK|MB_ICONINFORMATION "Program zostanie odinstalowany, ale jego pomocnik (usługa Windowsa RegulatedSpaceHelper) zostaje na komputerze, bo Windows nie dostał zgody na jego usunięcie.$\r$\n$\r$\nPomocnik sam się nie uruchamia. Żeby go usunąć, zainstaluj program ponownie i wybierz w ustawieniach „Usuń pomocnika”."
          ${endIf}
        ${endIf}
        ClearErrors
      ${else}
        ; rs-setup („remove”) leaves here what this program has no right to look for: how many changes stay in force, or that
        ; nobody can count them, and whether Windows kept the task that measures a start (ExecShellWait gives no exit code). The registry is the 64-bit one since un.onInit (electron-builder).
        StrCpy $R0 ""
        ReadRegDWORD $R1 HKLM "SOFTWARE\${RS_HELPER_FOLDER}" "ActiveChanges"
        ReadRegDWORD $R2 HKLM "SOFTWARE\${RS_HELPER_FOLDER}" "UnknownChanges"
        ${if} $R2 > 0
          StrCpy $R0 "Część zmian wprowadzonych w „Co zamula” (autostart, zadania, usługi) mogła zostać w mocy, ale ich zapisu nie da się odczytać.$\r$\n$\r$\n"
        ${elseIf} $R1 > 0
          StrCpy $R0 "Zmiany wprowadzone w „Co zamula” (autostart, zadania, usługi) zostają w mocy, a ich poprzednie ustawienia są zapisane na tym komputerze. Żeby je przywrócić, zainstaluj program i pomocnika ponownie i cofnij zmiany w zakładce „Zmiany”.$\r$\n$\r$\n"
        ${endIf}
        ReadRegDWORD $R1 HKLM "SOFTWARE\${RS_HELPER_FOLDER}" "TaskLeft"
        ${if} $R1 > 0
          StrCpy $R0 "$R0W Harmonogramie zadań Windowsa, w folderze „${RS_HELPER_FOLDER}”, zostało zadanie „Pomiar startu”. Usuń je tam. Inaczej Windows usunie je sam, najpóźniej 30 dni po zamówieniu pomiaru.$\r$\n$\r$\n"
        ${endIf}
        SetShellVarContext all
        FindFirst $R1 $R2 "$APPDATA\${RS_HELPER_FOLDER}.obcy-*"
        FindClose $R1
        ${if} $R2 != ""
          StrCpy $R0 "$R0Na dysku zostaje folder, który pomocnik odłożył, bo ktoś zmienił jego uprawnienia:$\r$\n$APPDATA\$R2"
        ${endIf}
        SetShellVarContext current
        ${if} $R0 != ""
          DetailPrint "Po pomocniku zostają zmiany z „Co zamula”, zadanie w Harmonogramie albo odłożony folder."
          ClearErrors
          ${GetParameters} $R1
          ${GetOptions} $R1 "/S" $R2
          ${if} ${Errors}
            MessageBox MB_OK|MB_ICONINFORMATION "$R0"
          ${endIf}
        ${endIf}
        ClearErrors
      ${endIf}
    ${endIf}
    Pop $R2
    Pop $R1
    Pop $R0
    Delete "$INSTDIR\resources\rs-installed"
  ${endIf}
  ; An update leaves the marker to electron-builder's atomic move of the files: it goes with them and comes back with them
  ; when the uninstall fails (a busy file) – the old version then starts as the installed app, never without it.
!macroend
