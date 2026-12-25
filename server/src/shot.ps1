# Staly proces: czyta z stdin "cel maksymalna_szerokosc", odpowiada JPEG-iem w base64 albo "err ..."
# "live monitor wersja": klatka podgladu na zywo, odpowiedz "liczba_monitorow wersja jpeg" albo "liczba_monitorow wersja" bez obrazu, gdy nic sie nie zmienilo
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing, System.Windows.Forms
Add-Type -ReferencedAssemblies System.Drawing -TypeDefinition @'
using System; using System.Drawing; using System.Drawing.Imaging; using System.IO; using System.Collections.Generic; using System.Runtime.InteropServices;
public static class Rig {
  [StructLayout(LayoutKind.Sequential)] public struct R { public int L, T, Rt, B; }
  delegate bool Cb(IntPtr m, IntPtr dc, ref R r, IntPtr d);
  [DllImport("user32.dll")] static extern bool SetProcessDpiAwarenessContext(IntPtr v);
  [DllImport("user32.dll")] static extern bool EnumDisplayMonitors(IntPtr dc, IntPtr clip, Cb cb, IntPtr d);
  [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
  [DllImport("dwmapi.dll")] static extern int DwmGetWindowAttribute(IntPtr h, int a, out R r, int size);
  static Rectangle Rect(R r) { return Rectangle.FromLTRB(r.L, r.T, r.Rt, r.B); }
  public static void Aware() { SetProcessDpiAwarenessContext(new IntPtr(-4)); }
  public static List<Rectangle> Monitors() {
    var l = new List<Rectangle>();
    EnumDisplayMonitors(IntPtr.Zero, IntPtr.Zero, delegate(IntPtr m, IntPtr dc, ref R r, IntPtr d) { l.Add(Rect(r)); return true; }, IntPtr.Zero);
    // Monitor glowny zawsze zaczyna sie w punkcie 0,0
    l.Sort((a, b) => (a.X == 0 && a.Y == 0) ? -1 : (b.X == 0 && b.Y == 0) ? 1 : a.X != b.X ? a.X.CompareTo(b.X) : a.Y.CompareTo(b.Y));
    return l;
  }
  [StructLayout(LayoutKind.Sequential)] struct CursorInfo { public int Size, Flags; public IntPtr Handle; public int X, Y; }
  [StructLayout(LayoutKind.Sequential)] struct IconInfo { public bool Icon; public int HotX, HotY; public IntPtr Mask, Color; }
  [DllImport("user32.dll")] static extern bool GetCursorInfo(ref CursorInfo c);
  [DllImport("user32.dll")] static extern bool GetIconInfo(IntPtr h, out IconInfo i);
  [DllImport("user32.dll")] static extern bool DrawIconEx(IntPtr dc, int x, int y, IntPtr icon, int w, int h, int step, IntPtr brush, int flags);
  [DllImport("gdi32.dll")] static extern bool DeleteObject(IntPtr h);
  [DllImport("msvcrt.dll", CallingConvention = CallingConvention.Cdecl)] static extern int memcmp(IntPtr a, IntPtr b, UIntPtr n);
  class Slot { public Bitmap Now, Before; public int Version; public string Jpeg; }
  static readonly Dictionary<int, Slot> slots = new Dictionary<int, Slot>();
  static void DrawCursor(Graphics g, Rectangle r) {
    var c = new CursorInfo(); c.Size = Marshal.SizeOf(c); IconInfo i;
    if (!GetCursorInfo(ref c) || (c.Flags & 1) == 0 || !GetIconInfo(c.Handle, out i)) return;
    if (i.Mask != IntPtr.Zero) DeleteObject(i.Mask);
    if (i.Color != IntPtr.Zero) DeleteObject(i.Color);
    IntPtr dc = g.GetHdc();
    try { DrawIconEx(dc, c.X - r.X - i.HotX, c.Y - r.Y - i.HotY, c.Handle, 0, 0, 0, IntPtr.Zero, 3); } finally { g.ReleaseHdc(dc); }
  }
  static bool Same(Bitmap a, Bitmap b) {
    var r = new Rectangle(Point.Empty, a.Size);
    var x = a.LockBits(r, ImageLockMode.ReadOnly, a.PixelFormat);
    try {
      var y = b.LockBits(r, ImageLockMode.ReadOnly, b.PixelFormat);
      try { return memcmp(x.Scan0, y.Scan0, (UIntPtr)(ulong)((long)x.Stride * x.Height)) == 0; } finally { b.UnlockBits(y); }
    } finally { a.UnlockBits(x); }
  }
  // seen: wersja, ktora telefon juz ma
  public static string Live(int n, int seen) {
    var all = Monitors();
    if (n < 1 || n > all.Count) throw new Exception("Nie ma monitora " + n + " (jest ich " + all.Count + ")");
    var rect = all[n - 1]; Slot s;
    if (!slots.TryGetValue(n, out s)) slots[n] = s = new Slot();
    if (s.Now == null || s.Now.Size != rect.Size) {
      if (s.Now != null) { s.Now.Dispose(); s.Before.Dispose(); }
      s.Now = new Bitmap(rect.Width, rect.Height, PixelFormat.Format32bppRgb);
      s.Before = new Bitmap(rect.Width, rect.Height, PixelFormat.Format32bppRgb);
      s.Jpeg = null;
    }
    using (var g = Graphics.FromImage(s.Now)) { g.CopyFromScreen(rect.Location, Point.Empty, rect.Size); DrawCursor(g, rect); }
    if (s.Jpeg == null || !Same(s.Now, s.Before)) {
      using (var ms = new MemoryStream()) using (var p = new EncoderParameters(1)) {
        p.Param[0] = new EncoderParameter(System.Drawing.Imaging.Encoder.Quality, 70L);
        s.Now.Save(ms, Array.Find(ImageCodecInfo.GetImageEncoders(), delegate(ImageCodecInfo c) { return c.MimeType == "image/jpeg"; }), p);
        s.Jpeg = Convert.ToBase64String(ms.GetBuffer(), 0, (int)ms.Length);
      }
      s.Version++;
      var old = s.Before; s.Before = s.Now; s.Now = old;
    }
    return all.Count + " " + s.Version + (seen == s.Version ? "" : " " + s.Jpeg);
  }
  public static Rectangle Active() { R r; DwmGetWindowAttribute(GetForegroundWindow(), 9, out r, 16); return Rect(r); }
}
'@
[Rig]::Aware()
function Get-Shot([string]$Target, [int]$MaxWidth, [string]$Region = 'full', [string]$Out = '') {
$monitors = [Rig]::Monitors()
$all = $monitors[0]
foreach ($m in $monitors) { $all = [Drawing.Rectangle]::Union($all, $m) }
if ($Target -eq 'all') { $rect = $all }
elseif ($Target -eq 'active') { $rect = [Drawing.Rectangle]::Intersect([Rig]::Active(), $all) }
else {
  $n = [int]$Target
  if ($n -lt 1 -or $n -gt $monitors.Count) { throw "Nie ma monitora $n (jest ich $($monitors.Count))" }
  $rect = $monitors[$n - 1]
}
$hw = [int][Math]::Floor($rect.Width / 2); $hh = [int][Math]::Floor($rect.Height / 2)
switch ($Region) {
  'left' { $rect.Width = $hw }
  'right' { $rect.X += $hw; $rect.Width -= $hw }
  'top' { $rect.Height = $hh }
  'bottom' { $rect.Y += $hh; $rect.Height -= $hh }
  'center' { $rect = New-Object Drawing.Rectangle ($rect.X + [int]($hw / 2)), ($rect.Y + [int]($hh / 2)), $hw, $hh }
  'cursor' { $c = [Windows.Forms.Cursor]::Position; $rect = [Drawing.Rectangle]::Intersect((New-Object Drawing.Rectangle ($c.X - 400), ($c.Y - 300), 800, 600), $all) }
}
if ($rect.Width -lt 1 -or $rect.Height -lt 1) { throw 'Brak aktywnego okna' }
$bmp = New-Object Drawing.Bitmap $rect.Width, $rect.Height
$g = [Drawing.Graphics]::FromImage($bmp)
$g.CopyFromScreen($rect.Location, [Drawing.Point]::Empty, $rect.Size)
if ($Out) {
  try {
    if ($Out -eq 'clipboard') { [Windows.Forms.Clipboard]::SetDataObject($bmp, $true, 10, 100) }
    else { $bmp.Save([Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($Out)), [Drawing.Imaging.ImageFormat]::Png) }
  } finally { $g.Dispose(); $bmp.Dispose() }
  return "$($rect.X) $($rect.Y) $($rect.Width) $($rect.Height)"
}
if ($MaxWidth -gt 0 -and $bmp.Width -gt $MaxWidth) {
  $small = New-Object Drawing.Bitmap $bmp, $MaxWidth, ([int]($bmp.Height * $MaxWidth / $bmp.Width))
  $bmp.Dispose(); $bmp = $small
}
$codec = [Drawing.Imaging.ImageCodecInfo]::GetImageEncoders() | Where-Object MimeType -eq 'image/jpeg'
$p = New-Object Drawing.Imaging.EncoderParameters 1
$p.Param[0] = New-Object Drawing.Imaging.EncoderParameter ([Drawing.Imaging.Encoder]::Quality), ([long]82)
$ms = New-Object IO.MemoryStream
$bmp.Save($ms, $codec, $p)
$bmp0 = $bmp.Width
$g.Dispose(); $bmp.Dispose()
"$($rect.X) $($rect.Y) $($rect.Width) $($rect.Height) $($bmp0) $([Convert]::ToBase64String($ms.ToArray()))"
}
while ($null -ne ($line = [Console]::In.ReadLine())) {
  $a = $line.Split(' ')
  try { [Console]::Out.WriteLine($(if ($a[0] -eq 'live') { [Rig]::Live([int]$a[1], [int]$a[2]) } elseif ($a.Count -ge 4) { Get-Shot $a[0] ([int]$a[1]) $a[2] $a[3] } else { Get-Shot $a[0] ([int]$a[1]) })) }
  catch { [Console]::Out.WriteLine('err ' + ($_.Exception.GetBaseException().Message -replace '\s+', ' ')) }
  [Console]::Out.Flush()
}
