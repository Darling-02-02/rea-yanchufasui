#define AppName "灵敏度加满的工作台"
#define AppVersion "0.1.0"

[Setup]
AppId={{8A2E3F0B-4C1D-4A6B-9F7E-2D5C8B1A0F33}
AppName={#AppName}
AppVersion={#AppVersion}
AppPublisher=灵敏度加满的工作台
DefaultDirName={localappdata}\Programs\YcfsWorkbench
DefaultGroupName={#AppName}
DisableProgramGroupPage=yes
OutputDir=..\dist-installer
OutputBaseFilename=YcfsWorkbench-Setup-{#AppVersion}
Compression=lzma2
SolidCompression=yes
WizardStyle=modern
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
UninstallDisplayIcon={app}\YcfsWorkbench.exe

[Tasks]
Name: "desktopicon"; Description: "创建桌面快捷方式"; GroupDescription: "附加任务:"

[Files]
Source: "..\YcfsWorkbench\publish\win-x64\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs

[Icons]
Name: "{group}\{#AppName}"; Filename: "{app}\YcfsWorkbench.exe"
Name: "{autodesktop}\{#AppName}"; Filename: "{app}\YcfsWorkbench.exe"; Tasks: desktopicon

[Run]
Filename: "{app}\YcfsWorkbench.exe"; Description: "启动 {#AppName}"; Flags: nowait postinstall skipifsilent
