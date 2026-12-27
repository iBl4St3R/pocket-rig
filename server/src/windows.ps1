param([Parameter(Mandatory)][ValidateSet('list','focus','minimize','close','desktop','key','folders','closefolders','shells','serve')][string]$Action, [long]$Id = 0, [int]$Key = 0, [int]$Times = 1)
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
Add-Type -TypeDefinition @'
using System; using System.Text; using System.Collections.Generic; using System.Runtime.InteropServices;
public static class Win {
  delegate bool Cb(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] static extern bool EnumWindows(Cb cb, IntPtr l);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] static extern int GetWindowLong(IntPtr h, int i);
  [DllImport("user32.dll")] static extern IntPtr GetWindow(IntPtr h, uint c);
  [DllImport("dwmapi.dll")] static extern int DwmGetWindowAttribute(IntPtr h, int a, out int v, int size);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr h);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int c);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern bool PostMessage(IntPtr h, uint m, IntPtr w, IntPtr l);
  [DllImport("user32.dll")] public static extern void keybd_event(byte k, byte s, uint f, UIntPtr e);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] static extern int GetClassName(IntPtr h, StringBuilder s, int n);
  public static string Class(IntPtr h) { var s = new StringBuilder(100); GetClassName(h, s, 100); return s.ToString(); }
  public static string Title(IntPtr h) { var s = new StringBuilder(400); GetWindowText(h, s, 400); return s.ToString(); }
  public static List<IntPtr> All() {
    var l = new List<IntPtr>();
    EnumWindows((h, x) => {
      int cloaked; DwmGetWindowAttribute(h, 14, out cloaked, 4);
      bool tool = (GetWindowLong(h, -20) & 0x80) != 0;
      if (IsWindowVisible(h) && cloaked == 0 && !tool && GetWindow(h, 4) == IntPtr.Zero && Title(h) != "" && Title(h) != "Program Manager") l.Add(h);
      return true; }, IntPtr.Zero);
    return l;
  }
  public static void Press(byte k) { keybd_event(k, 0, 1, UIntPtr.Zero); keybd_event(k, 0, 3, UIntPtr.Zero); }
}
'@
function Invoke-Win([string]$Action, [long]$Id, [int]$Key, [int]$Times) {
# Shelle uruchomione przez sesje Claude Code o podanym PID, takze te w tle
if ($Action -eq 'shells') {
  return @(Get-CimInstance Win32_Process -Filter "ParentProcessId=$Id" -Property Name | Where-Object { $_.Name -in 'bash.exe','sh.exe','powershell.exe','pwsh.exe' }).Count
}
if ($Action -eq 'list') {
  $r = @(foreach ($h in [Win]::All()) {
    $p = 0; [void][Win]::GetWindowThreadProcessId($h, [ref]$p)
    [pscustomobject]@{ id = $h.ToInt64(); title = [Win]::Title($h); program = (Get-Process -Id $p -ErrorAction SilentlyContinue).ProcessName; minimized = [Win]::IsIconic($h) }
  })
  ConvertTo-Json -InputObject $r -Compress
  return
}
# Tylko okna folderow. Pulpit, pasek zadan i okno trwajacego kopiowania maja inne klasy.
if ($Action -in 'folders', 'closefolders') {
  $f = @([Win]::All() | Where-Object { [Win]::Class($_) -eq 'CabinetWClass' })
  if ($Action -eq 'closefolders') { foreach ($h in $f) { [void][Win]::PostMessage($h, 0x10, [IntPtr]::Zero, [IntPtr]::Zero) } }
  $f.Count
  return
}
if ($Action -eq 'desktop') { (New-Object -ComObject Shell.Application).MinimizeAll(); return }
if ($Action -eq 'key') {
  # Tylko klawisze glosnosci i multimediow
  if ($Key -lt 0xAD -or $Key -gt 0xB3) { throw 'Niedozwolony klawisz' }
  for ($i = 0; $i -lt [Math]::Min($Times, 50); $i++) { [Win]::Press($Key) }
  return
}
$h = [IntPtr]$Id
if (-not [Win]::All().Contains($h)) { throw 'Nie ma juz takiego okna' }
switch ($Action) {
  'minimize' { [void][Win]::ShowWindow($h, 6) }
  'close' { [void][Win]::PostMessage($h, 0x10, [IntPtr]::Zero, [IntPtr]::Zero) }
  'focus' {
    if ([Win]::IsIconic($h)) { [void][Win]::ShowWindow($h, 9) }
    [Win]::Press(0x12) # Windows pozwala zmienic aktywne okno dopiero po nacisnieciu klawisza
    [void][Win]::SetForegroundWindow($h)
    Start-Sleep -Milliseconds 150
    if ([Win]::GetForegroundWindow() -ne $h) { throw 'Windows nie pozwolil przelaczyc okna' }
  }
}
}
if ($Action -ne 'serve') { Invoke-Win $Action $Id $Key $Times; exit }
# Staly proces: jedna linia pytania, jedna linia odpowiedzi
while ($null -ne ($line = [Console]::In.ReadLine())) {
  $a = $line.Split(' ')
  try { [Console]::Out.WriteLine("$(Invoke-Win $a[0] ([long]$a[1]) ([int]$a[2]) ([int]$a[3]))") }
  catch { [Console]::Out.WriteLine('err ' + ($_.Exception.GetBaseException().Message -replace '\s+', ' ')) }
  [Console]::Out.Flush()
}
