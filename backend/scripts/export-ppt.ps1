param(
  [Parameter(Mandatory = $true)][string]$Path,
  [Parameter(Mandatory = $true)][string]$OutDir
)

$ErrorActionPreference = 'Stop'

if (-not (Test-Path -LiteralPath $Path)) {
  Write-Error "File not found: $Path"
  exit 2
}

New-Item -ItemType Directory -Force -Path $OutDir | Out-Null

$powerpoint = New-Object -ComObject PowerPoint.Application
try {
  # ReadOnly, Untitled = false, WithWindow = false (no window on the user screen)
  $deck = $powerpoint.Presentations.Open($Path, $true, $false, $false)
  try {
    $deck.Export($OutDir, 'PNG', 1920, 1080)
  } finally {
    $deck.Close()
  }
} finally {
  $powerpoint.Quit()
  [System.Runtime.InteropServices.Marshal]::ReleaseComObject($powerpoint) | Out-Null
}

Get-ChildItem -Path $OutDir -Filter '*.PNG' | Sort-Object Name | ForEach-Object {
  Write-Output $_.Name
}
