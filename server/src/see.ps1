# Staly proces, tylko odczyt: "<uchwyt okna> <limit znakow>" -> JSON { method, text } albo "err ..."
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = New-Object Text.UTF8Encoding $false
Add-Type -AssemblyName WindowsBase, UIAutomationClient, UIAutomationTypes, System.Drawing, System.Runtime.WindowsRuntime
Add-Type -TypeDefinition @'
using System; using System.Runtime.InteropServices;
public static class See {
  [StructLayout(LayoutKind.Sequential)] public struct R { public int L, T, Rt, B; }
  [DllImport("user32.dll")] public static extern bool SetProcessDpiAwarenessContext(IntPtr v);
  [DllImport("dwmapi.dll")] public static extern int DwmGetWindowAttribute(IntPtr h, int a, out R r, int size);
  [DllImport("user32.dll")] public static extern bool IsWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr h);
}
'@
[void][See]::SetProcessDpiAwarenessContext([IntPtr](-4))
$AE = [Windows.Automation.AutomationElement]
$cache = New-Object Windows.Automation.CacheRequest
foreach ($p in $AE::NameProperty, $AE::ControlTypeProperty, $AE::IsOffscreenProperty, $AE::IsPasswordProperty) { $cache.Add($p) }
$cache.AutomationElementMode = 'None'
$asleep = @{}

function Read-Tree([IntPtr]$h) {
  $w = $AE::FromHandle($h) # przed Activate: element z samej pamieci podrecznej nie nadaje sie do szukania
  $s = $cache.Activate()
  try { $all = $w.FindAll('Descendants', [Windows.Automation.Automation]::ControlViewCondition) } finally { $s.Dispose() }
  $last = ''
  $out = New-Object Collections.Generic.List[string]
  foreach ($e in $all) {
    $c = $e.Cached
    if ($c.IsOffscreen -or $c.IsPassword -or [string]::IsNullOrWhiteSpace($c.Name)) { continue }
    $n = ($c.Name -replace '\s+', ' ').Trim()
    if ($n -eq $last) { continue }
    $last = $n
    $t = $c.ControlType.ProgrammaticName -replace '^ControlType\.', ''
    if ($t -in 'Text', 'Document', 'Group', 'Custom', 'Pane') { $out.Add($n) } else { $out.Add("[$t] $n") }
  }
  , $out
}

[void][Windows.Media.Ocr.OcrEngine, Windows.Foundation, ContentType = WindowsRuntime]
[void][Windows.Graphics.Imaging.BitmapDecoder, Windows.Foundation, ContentType = WindowsRuntime]
$asTask = ([WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1' })[0]
function Wait-Op($op, $type) { $t = $asTask.MakeGenericMethod($type).Invoke($null, @($op)); $t.Wait(); $t.Result }
$ocr = [Windows.Media.Ocr.OcrEngine]::TryCreateFromUserProfileLanguages()
function Read-Ocr([IntPtr]$h) {
  $r = New-Object See+R
  [void][See]::DwmGetWindowAttribute($h, 9, [ref]$r, 16)
  Read-Rect $r
}
function Read-Rect($r) {
  $b = New-Object Drawing.Bitmap ($r.Rt - $r.L), ($r.B - $r.T)
  $g = [Drawing.Graphics]::FromImage($b)
  $ms = New-Object IO.MemoryStream
  try {
    $g.CopyFromScreen($r.L, $r.T, 0, 0, $b.Size)
    $b.Save($ms, [Drawing.Imaging.ImageFormat]::Bmp); $ms.Position = 0
    $dec = Wait-Op ([Windows.Graphics.Imaging.BitmapDecoder]::CreateAsync([IO.WindowsRuntimeStreamExtensions]::AsRandomAccessStream($ms))) ([Windows.Graphics.Imaging.BitmapDecoder])
    $bmp = Wait-Op ($dec.GetSoftwareBitmapAsync()) ([Windows.Graphics.Imaging.SoftwareBitmap])
    $res = Wait-Op ($ocr.RecognizeAsync($bmp)) ([Windows.Media.Ocr.OcrResult])
    $res.Lines | ForEach-Object { $_.Text }
  } finally { $g.Dispose(); $b.Dispose(); $ms.Dispose() }
}

while ($null -ne ($line = [Console]::In.ReadLine())) {
  try {
    $a = $line.Split(' ')
    if ($a[0] -eq 'password') {
      $f = $AE::FocusedElement
      [Console]::Out.WriteLine((ConvertTo-Json -Compress -InputObject @{ text = "$($null -ne $f -and $f.Current.IsPassword)" })); [Console]::Out.Flush(); continue
    }
    if ($a[0] -eq 'at') {
      # Element i dwaj najblizsi rodzice: klikniecie trafia czesto w napis lub ikone wewnatrz przycisku
      $e = $AE::FromPoint((New-Object Windows.Point -ArgumentList ([double]$a[1]), ([double]$a[2])))
      $names = @()
      for ($i = 0; $i -lt 3 -and $null -ne $e; $i++) {
        $t = $e.Current.ControlType.ProgrammaticName -replace '^ControlType\.', ''
        $n = "$($e.Current.Name)".Trim()
        if ($t -in 'Window', 'TitleBar') { break }
        if ($n -and $n.Length -lt 80 -and $t -ne 'Document') { $names += "${t}: $n" }
        $e = [Windows.Automation.TreeWalker]::ControlViewWalker.GetParent($e)
      }
      if (-not $names -and $ocr) {
        # Program nie podaje nazwy: czytamy napis wokol punktu
        $r = New-Object See+R; $r.L = [int]$a[1] - 130; $r.Rt = [int]$a[1] + 130; $r.T = [int]$a[2] - 28; $r.B = [int]$a[2] + 28
        $near = (Read-Rect $r) -join ' '
        if ($near) { $names = @("Napis: $near") }
      }
      [Console]::Out.WriteLine((ConvertTo-Json -Compress -InputObject @{ text = ($names -join ' / ') })); [Console]::Out.Flush(); continue
    }
    $h = [IntPtr][long]$a[0]; $limit = [int]$a[1]
    if (-not [See]::IsWindow($h)) { throw 'Nie ma juz tego okna' }
    $method = 'elementy okna'
    $lines = Read-Tree $h
    $size = ($lines | Measure-Object Length -Sum).Sum
    if ($size -lt 300 -and -not $asleep[$a[0]]) {
      # Discord i podobne programy udostepniaja tresc dopiero chwile po pierwszym pytaniu
      Start-Sleep -Milliseconds 1200
      $lines = Read-Tree $h
      $size = ($lines | Measure-Object Length -Sum).Sum
      if ($size -lt 300) { $asleep[$a[0]] = $true }
    }
    if ($size -lt 300 -and $ocr -and -not [See]::IsIconic($h)) {
      $o = @(Read-Ocr $h)
      if (($o | Measure-Object Length -Sum).Sum -gt $size) { $lines = $o; $method = 'odczyt z obrazu (moga byc literowki; widac tez okna, ktore je zaslaniaja)' }
    }
    $text = $lines -join "`n"
    if ($text.Length -gt $limit) {
      # Najpierw odpadaja przyciski i ikony, potem srodek: tresc bywa na koncu (np. czat)
      $text = (@($lines) | Where-Object { $_ -notmatch '^\[(Button|Image|TreeItem|ListItem|TabItem|MenuItem|Hyperlink|Separator)\]' }) -join "`n"
      if ($text.Length -gt $limit) { $k = [int]($limit / 4); $text = $text.Substring(0, $k) + "`n[...]`n" + $text.Substring($text.Length - ($limit - $k)) }
    }
    [Console]::Out.WriteLine((ConvertTo-Json -Compress -InputObject @{ method = $method; text = $text }))
  } catch { [Console]::Out.WriteLine('err ' + ($_.Exception.GetBaseException().Message -replace '\s+', ' ')) }
  [Console]::Out.Flush()
}
