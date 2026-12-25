# Staly proces wejscia: czyta polecenia z stdin, na kazde odpowiada jedna linia "ok ..." albo "err ..."
$ErrorActionPreference = 'Stop'
Add-Type -TypeDefinition @'
using System; using System.Text; using System.Threading; using System.Runtime.InteropServices;
public static class Inp {
  [StructLayout(LayoutKind.Sequential)] struct MI { public int dx, dy; public uint data, flags, time; public IntPtr extra; }
  [StructLayout(LayoutKind.Sequential)] struct KI { public ushort vk, scan; public uint flags, time; public IntPtr extra; }
  [StructLayout(LayoutKind.Explicit)] struct U { [FieldOffset(0)] public MI m; [FieldOffset(0)] public KI k; }
  [StructLayout(LayoutKind.Sequential)] struct INPUT { public uint type; public U u; }
  [DllImport("user32.dll", SetLastError=true)] static extern uint SendInput(uint n, INPUT[] i, int size);
  [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] static extern bool IsWindow(IntPtr h);
  [DllImport("user32.dll")] static extern bool IsIconic(IntPtr h);
  [DllImport("user32.dll")] static extern bool ShowWindow(IntPtr h, int c);
  [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr h);
  static void Send(params INPUT[] i) { if (SendInput((uint)i.Length, i, Marshal.SizeOf(typeof(INPUT))) != i.Length) throw new Exception("Windows zablokowal wejscie"); }
  static INPUT K(ushort vk, ushort scan, uint f) { var i = new INPUT { type = 1 }; i.u.k = new KI { vk = vk, scan = scan, flags = f }; return i; }
  static INPUT M(int dx, int dy, uint data, uint f) { var i = new INPUT(); i.u.m = new MI { dx = dx, dy = dy, data = data, flags = f }; return i; }
  [DllImport("user32.dll")] static extern bool SetProcessDpiAwarenessContext(IntPtr v);
  [DllImport("user32.dll")] static extern bool SetCursorPos(int x, int y);
  [StructLayout(LayoutKind.Sequential)] struct P { public int x, y; }
  [DllImport("user32.dll")] static extern IntPtr WindowFromPoint(P p);
  [DllImport("user32.dll")] static extern IntPtr GetAncestor(IntPtr h, uint f);
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  public static void Aware() { SetProcessDpiAwarenessContext(new IntPtr(-4)); }
  static string Info(IntPtr h) {
    uint pid; GetWindowThreadProcessId(h, out pid);
    string name = "?"; try { name = System.Diagnostics.Process.GetProcessById((int)pid).ProcessName; } catch {}
    var s = new StringBuilder(400); GetWindowText(h, s, 400);
    return h.ToInt64() + " " + Convert.ToBase64String(Encoding.UTF8.GetBytes(name)) + " " + Convert.ToBase64String(Encoding.UTF8.GetBytes(s.ToString()));
  }
  public static string ActiveInfo() { return Info(GetForegroundWindow()); }
  public static string At(int x, int y) { return Info(GetAncestor(WindowFromPoint(new P { x = x, y = y }), 2)); }
  public static void To(int x, int y) { if (!SetCursorPos(x, y)) throw new Exception("Nie mozna ruszyc kursorem"); Thread.Sleep(60); }
  public static long Active() { return GetForegroundWindow().ToInt64(); }
  public static void Text(string s) { foreach (char c in s) { Send(K(0, c, 4), K(0, c, 6)); Thread.Sleep(2); } }
  public static void Keys(ushort[] v) {
    foreach (var k in v) Send(K(k, 0, Ext(k)));
    for (int i = v.Length - 1; i >= 0; i--) Send(K(v[i], 0, Ext(v[i]) | 2));
  }
  static uint Ext(ushort k) { return (k >= 0x21 && k <= 0x28) || k == 0x2E ? 1u : 0u; }
  public static void Move(int x, int y) { Send(M(x, y, 0, 1)); }
  public static void Click(bool right) { Send(M(0, 0, 0, right ? 8u : 2u), M(0, 0, 0, right ? 16u : 4u)); }
  public static void Scroll(int n) { Send(M(0, 0, unchecked((uint)(n * 120)), 0x800)); }
  public static void Focus(long id) {
    var h = new IntPtr(id);
    if (!IsWindow(h)) throw new Exception("Nie ma juz tego okna");
    if (GetForegroundWindow() == h) return;
    if (IsIconic(h)) ShowWindow(h, 9);
    Send(K(0x12, 0, 0), K(0x12, 0, 2));
    SetForegroundWindow(h); Thread.Sleep(200);
    if (GetForegroundWindow() != h) throw new Exception("Windows nie pozwolil przelaczyc okna");
  }
}
'@
[Inp]::Aware()
[Console]::Out.WriteLine('ready'); [Console]::Out.Flush()
while ($null -ne ($line = [Console]::In.ReadLine())) {
  $a = $line.Split(' ')
  try {
    $r = ''
    switch ($a[0]) {
      'text' { [Inp]::Focus([long]$a[1]); [Inp]::Text([Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($a[2]))) }
      'keys' { for ($i = 0; $i -lt [int]$a[1]; $i++) { [Inp]::Keys([uint16[]]($a[2].Split(','))) } }
      'move' { [Inp]::Move([int]$a[1], [int]$a[2]) }
      'click' { [Inp]::Click($a[1] -eq 'right') }
      'scroll' { [Inp]::Scroll([int]$a[1]) }
      'focus' { [Inp]::Focus([long]$a[1]) }
      'to' { [Inp]::To([int]$a[1], [int]$a[2]) }
      'info' { $r = [Inp]::ActiveInfo() }
      'at' { $r = [Inp]::At([int]$a[1], [int]$a[2]) }
      'active' { $r = [Inp]::Active() }
      default { throw 'Nieznane polecenie' }
    }
    [Console]::Out.WriteLine("ok $r")
  } catch { [Console]::Out.WriteLine('err ' + ($_.Exception.GetBaseException().Message -replace '\s+', ' ')) }
  [Console]::Out.Flush()
}
