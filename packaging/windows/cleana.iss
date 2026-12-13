; Windows-Installer für Cleana (Inno Setup 6)
;   iscc /DMyVersion=2.0.0 packaging\windows\cleana.iss   → dist\Cleana-Setup-2.0.0.exe
#ifndef MyVersion
  #define MyVersion "0.0.0"
#endif

[Setup]
AppId={{3562993C-DFA2-4E97-940E-53E41B80D697}
AppName=Cleana
AppVersion={#MyVersion}
AppVerName=Cleana {#MyVersion}
AppPublisher=noosmedia
DefaultDirName={autopf}\Cleana
DefaultGroupName=Cleana
DisableProgramGroupPage=yes
PrivilegesRequired=lowest
PrivilegesRequiredOverridesAllowed=dialog
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
OutputDir=..\..\dist
OutputBaseFilename=Cleana-Setup-{#MyVersion}
SetupIconFile=..\..\assets\cleana.ico
UninstallDisplayIcon={app}\Cleana.exe
UninstallDisplayName=Cleana
Compression=lzma2/max
SolidCompression=yes
WizardStyle=modern
CloseApplications=yes

[Languages]
Name: "german"; MessagesFile: "compiler:Languages\German.isl"

[Tasks]
Name: "desktopicon"; Description: "{cm:CreateDesktopIcon}"; GroupDescription: "{cm:AdditionalIcons}"

[Files]
Source: "..\..\dist\Cleana\*"; DestDir: "{app}"; Flags: recursesubdirs createallsubdirs ignoreversion

[Icons]
Name: "{autoprograms}\Cleana"; Filename: "{app}\Cleana.exe"
Name: "{autodesktop}\Cleana"; Filename: "{app}\Cleana.exe"; Tasks: desktopicon

[Run]
Filename: "{app}\Cleana.exe"; Description: "{cm:LaunchProgram,Cleana}"; Flags: nowait postinstall skipifsilent

[UninstallDelete]
Type: files; Name: "{userstartup}\Cleana.cmd"
