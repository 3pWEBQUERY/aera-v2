Unicode true
RequestExecutionLevel user
ManifestDPIAware true
SetCompressor /SOLID lzma
Name "Ovateo"
OutFile "dist\Ovateo-Setup.exe"
InstallDir "$LOCALAPPDATA\Programs\Ovateo"
BrandingText "Ovateo"
!include "MUI2.nsh"
!include "LogicLib.nsh"
!define UNINSTALL "Software\Microsoft\Windows\CurrentVersion\Uninstall\Ovateo.Windows"
!define VERSION "2.1.0"
VIProductVersion "${VERSION}.0"
VIAddVersionKey "ProductName" "Ovateo"
VIAddVersionKey "CompanyName" "Ovateo"
VIAddVersionKey "FileDescription" "Ovateo für Windows"
VIAddVersionKey "LegalCopyright" "© Ovateo"
VIAddVersionKey "FileVersion" "${VERSION}"
!define MUI_ICON "App\Ovateo.ico"
!define MUI_UNICON "App\Ovateo.ico"
!define MUI_ABORTWARNING
!define MUI_WELCOMEFINISHPAGE_BITMAP "App\Wizard.bmp"
!define MUI_COMPONENTSPAGE_TEXT_TOP "Ovateo für Windows verbindet sich direkt mit Ovateo. Du meldest dich in der App an. Wähle deine Verknüpfungen."
!insertmacro MUI_PAGE_COMPONENTS
!insertmacro MUI_PAGE_INSTFILES
!define MUI_FINISHPAGE_RUN "$INSTDIR\Ovateo.exe"
!define MUI_FINISHPAGE_RUN_TEXT "Ovateo öffnen"
!define MUI_FINISHPAGE_TEXT "Ovateo ist für dein Windows-Konto installiert. Im Startmenü findest du auch den Schnellzugriff. Mit Strg + K kannst du in der App nach Funktionen suchen."
!insertmacro MUI_PAGE_FINISH
!define MUI_UNCONFIRMPAGE_TEXT_TOP "Ovateo, Verknüpfungen, lokale Sitzung und Leseliste werden entfernt. Sichere zuerst deinen Postfachschlüssel. Die verschlüsselten Schlüssel bleiben im Windows-Profil."
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "German"

Function .onInit
  ReadRegDWORD $0 HKLM "Software\Microsoft\NET Framework Setup\NDP\v4\Full" "Release"
  ${If} $0 < 528040
    MessageBox MB_OK|MB_ICONSTOP "Installiere zuerst .NET Framework 4.8 über Windows Update." /SD IDOK
    Abort
  ${EndIf}
FunctionEnd

Section "Ovateo" Main
  SectionIn RO
  SetShellVarContext current
  SetOutPath "$INSTDIR"
  File "dist\Ovateo.exe"
  DeleteRegValue HKCU "Software\Ovateo\Windows" "Home"
  WriteRegStr HKCU "Software\Classes\com.ovateo.members.auth" "" "URL:Ovateo Anmeldung"
  WriteRegStr HKCU "Software\Classes\com.ovateo.members.auth" "URL Protocol" ""
  WriteRegStr HKCU "Software\Classes\com.ovateo.members.auth\shell\open\command" "" '$\"$INSTDIR\Ovateo.exe$\" --auth $\"%1$\"'
  WriteUninstaller "$INSTDIR\Uninstall.exe"
  CreateDirectory "$SMPROGRAMS\Ovateo"
  CreateShortcut "$SMPROGRAMS\Ovateo\Ovateo.lnk" "$INSTDIR\Ovateo.exe"
  CreateShortcut "$SMPROGRAMS\Ovateo\Ovateo Schnellzugriff.lnk" "$INSTDIR\Ovateo.exe" "--quick"
  WriteRegStr HKCU "${UNINSTALL}" "DisplayName" "Ovateo"
  WriteRegStr HKCU "${UNINSTALL}" "DisplayIcon" "$INSTDIR\Ovateo.exe"
  WriteRegStr HKCU "${UNINSTALL}" "DisplayVersion" "${VERSION}"
  WriteRegStr HKCU "${UNINSTALL}" "Publisher" "Ovateo"
  WriteRegStr HKCU "${UNINSTALL}" "URLInfoAbout" "https://ovateo.com"
  WriteRegStr HKCU "${UNINSTALL}" "UninstallString" '$\"$INSTDIR\Uninstall.exe$\"'
  WriteRegDWORD HKCU "${UNINSTALL}" "NoModify" 1
  WriteRegDWORD HKCU "${UNINSTALL}" "NoRepair" 1
SectionEnd

Section "Desktop-Symbol" Desktop
  IfFileExists "$DESKTOP\Ovateo.lnk" done
  CreateShortcut "$DESKTOP\Ovateo.lnk" "$INSTDIR\Ovateo.exe"
  IfErrors done
  WriteRegDWORD HKCU "${UNINSTALL}" "Desktop" 1
  done:
SectionEnd

Section /o "Strg + Alt + O" Keys
  CreateShortcut "$SMPROGRAMS\Ovateo\Ovateo Schnellzugriff.lnk" "$INSTDIR\Ovateo.exe" "--quick" "$INSTDIR\Ovateo.exe" 0 SW_SHOWNORMAL "CONTROL|ALT|O"
SectionEnd

!insertmacro MUI_FUNCTION_DESCRIPTION_BEGIN
  !insertmacro MUI_DESCRIPTION_TEXT ${Main} "Installation im Startmenü. Der Schnellzugriff findet Funktionen und öffnet Ovateo-Links."
  !insertmacro MUI_DESCRIPTION_TEXT ${Desktop} "Öffne Ovateo direkt vom Desktop aus."
  !insertmacro MUI_DESCRIPTION_TEXT ${Keys} "Öffne den Schnellzugriff auch aus anderen Programmen. Die Tastenkombination muss frei sein."
!insertmacro MUI_FUNCTION_DESCRIPTION_END

Section "Uninstall"
  ReadRegStr $1 HKCU "Software\Classes\com.ovateo.members.auth\shell\open\command" ""
  StrCmp $1 '$\"$INSTDIR\Ovateo.exe$\" --auth $\"%1$\"' 0 +2
  DeleteRegKey HKCU "Software\Classes\com.ovateo.members.auth"
  SetShellVarContext current
  Delete "$SMPROGRAMS\Ovateo\Ovateo.lnk"
  Delete "$SMPROGRAMS\Ovateo\Ovateo Schnellzugriff.lnk"
  RMDir "$SMPROGRAMS\Ovateo"
  ReadRegDWORD $0 HKCU "${UNINSTALL}" "Desktop"
  ${If} $0 == 1
    Delete "$DESKTOP\Ovateo.lnk"
  ${EndIf}
  Delete "$LOCALAPPDATA\Ovateo\Windows\Session.dat"
  Delete "$LOCALAPPDATA\Ovateo\Windows\Library.dat"
  Delete "$LOCALAPPDATA\Ovateo\Windows\Codecs\webp-*.dll"
  RMDir "$LOCALAPPDATA\Ovateo\Windows\Codecs"
  Delete "$LOCALAPPDATA\Ovateo\Windows\Calls\Ovateo-*.exe"
  RMDir "$LOCALAPPDATA\Ovateo\Windows\Calls"
  RMDir "$LOCALAPPDATA\Ovateo\Windows"
  Delete "$INSTDIR\Ovateo.exe"
  Delete "$INSTDIR\Uninstall.exe"
  RMDir "$INSTDIR"
  DeleteRegKey HKCU "${UNINSTALL}"
  DeleteRegValue HKCU "Software\Ovateo\Windows" "Home"
  DeleteRegKey /ifempty HKCU "Software\Ovateo\Windows"
  DeleteRegKey /ifempty HKCU "Software\Ovateo"
SectionEnd
