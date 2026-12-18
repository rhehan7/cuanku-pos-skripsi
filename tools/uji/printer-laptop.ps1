<#
  Uji printer tanpa printer (Log Q-190 f): laptop Windows berpura-pura menjadi printer Bluetooth.
  Syarat (dilakukan pemilik sekali): HP dan laptop sudah di-pair, lalu di Windows
  Pengaturan Bluetooth lainnya → tab COM Ports → Add → Incoming → OK (dapat nomor COM, mis. COM7).
  Lalu di HP: pilih laptop sebagai printer → [Cetak] / [Cetak contoh]. Skrip ini menerima byte yang dikirim aplikasi,
  menyimpannya (.bin, satu file per kiriman), dan menampilkan isi nota seperti yang akan dicetak (perintah ESC/POS
  diterjemahkan). Kiriman dianggap selesai bila 3 detik tidak ada byte baru; penerima tetap menunggu kiriman berikutnya
  sampai waktunya habis, jadi bisa mencetak beberapa kali dalam satu sesi.

  Pakai: powershell -File tools/uji/printer-laptop.ps1 -Port COM7 [-Detik 600] [-Folder <folder .bin>]
         powershell -File tools/uji/printer-laptop.ps1 -Berkas kiriman.bin   (hanya menerjemahkan file yang sudah ada)
#>
param(
  [string]$Port,
  [int]$Detik = 600,
  [string]$Folder = $env:TEMP,
  [string]$Berkas
)

# Terjemahkan perintah ESC/POS yang dipakai src/domain/escpos.ts menjadi teks yang bisa dibaca
function Terjemahkan([byte[]]$b) {
  $out = New-Object System.Text.StringBuilder
  $i = 0
  while ($i -lt $b.Length) {
    $c = $b[$i]
    if ($c -eq 0x1B -and $i + 1 -lt $b.Length) {
      # Bukan `switch`: di PowerShell `continue` di dalam switch tidak melompat ke putaran while berikutnya
      $cmd = [char]$b[$i + 1]
      if ($cmd -ceq '@') { $null = $out.Append('[mulai]'); $i += 2 }
      elseif ($cmd -ceq 'E') { $null = $out.Append($(if ($b[$i + 2]) { '[tebal]' } else { '[/tebal]' })); $i += 3 }
      elseif ($cmd -ceq 'a') { $null = $out.Append(@('[kiri]', '[tengah]', '[kanan]')[[math]::Min($b[$i + 2], 2)]); $i += 3 }
      elseif ($cmd -ceq 'd') { $null = $out.Append("`n" * $b[$i + 2]); $i += 3 }
      else { $null = $out.Append("[ESC $cmd]"); $i += 2 }
      continue
    } elseif ($c -eq 0x1D -and $i + 1 -lt $b.Length) {
      $cmd = [char]$b[$i + 1]
      if ($cmd -ceq 'V') { $null = $out.Append('[potong]'); $i += 4; continue }
      if ($cmd -ceq 'v' -and $i + 7 -lt $b.Length) {
        # GS v 0 m xL xH yL yH + data: gambar raster (lebar dalam byte × 8 titik)
        $x = $b[$i + 4] + 256 * $b[$i + 5]; $y = $b[$i + 6] + 256 * $b[$i + 7]
        $null = $out.Append("[gambar $($x * 8)x$y titik]`n")
        $i += 8 + $x * $y
        continue
      }
      $null = $out.Append("[GS $cmd]"); $i += 2; continue
    } elseif ($c -eq 0x0A) {
      $null = $out.Append("`n")
    } elseif ($c -ge 0x20 -and $c -lt 0x7F) {
      $null = $out.Append([char]$c)
    } else {
      $null = $out.Append(('<{0:X2}>' -f $c))
    }
    $i++
  }
  $out.ToString()
}

if ($Berkas) {
  Write-Host (Terjemahkan ([System.IO.File]::ReadAllBytes((Resolve-Path $Berkas))))
  exit 0
}
if (-not $Port) { throw 'Sebutkan -Port (mis. COM7) atau -Berkas.' }

$sp = New-Object System.IO.Ports.SerialPort $Port, 115200
$sp.Open()
Write-Host "Menunggu kiriman dari HP di $Port selama $Detik detik..."
$buf = New-Object System.Collections.Generic.List[byte]
$akhir = (Get-Date).AddSeconds($Detik)
$terakhirMasuk = $null
$ke = 0
while ((Get-Date) -lt $akhir) {
  $n = $sp.BytesToRead
  if ($n -gt 0) {
    $chunk = New-Object byte[] $n
    $null = $sp.Read($chunk, 0, $n)
    $buf.AddRange($chunk)
    $terakhirMasuk = Get-Date
  } elseif ($terakhirMasuk -and ((Get-Date) - $terakhirMasuk).TotalSeconds -gt 3) {
    # 3 detik tanpa byte baru: satu kiriman selesai → simpan, tampilkan, lalu tunggu kiriman berikutnya
    $ke++
    $b = $buf.ToArray()
    $file = Join-Path $Folder "cuanku-cetak-$ke.bin"
    [System.IO.File]::WriteAllBytes($file, $b)
    Write-Host "===== kiriman ke-$ke pukul $(Get-Date -Format 'HH:mm:ss'): $($b.Length) byte, disimpan di $file ====="
    Write-Host (Terjemahkan $b)
    $buf.Clear()
    $terakhirMasuk = $null
  } else {
    Start-Sleep -Milliseconds 100
  }
}
$sp.Close()
Write-Host "Selesai: $ke kiriman diterima."
