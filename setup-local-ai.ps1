$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $MyInvocation.MyCommand.Path
$runtime = Join-Path $root 'runtime'
$uv = Join-Path $runtime 'uv.exe'
$uvZip = Join-Path $runtime 'uv-windows.zip'
New-Item -ItemType Directory -Path $runtime -Force | Out-Null
$env:UV_PYTHON_INSTALL_DIR = Join-Path $runtime 'python'
$env:UV_CACHE_DIR = Join-Path $runtime 'cache'
$env:HF_HOME = Join-Path $root 'model_cache'
$tempDir = Join-Path $runtime 'temp'
New-Item -ItemType Directory -Path $tempDir -Force | Out-Null
$env:TEMP = $tempDir
$env:TMP = $tempDir

if (!(Test-Path -LiteralPath $uv)) {
    Write-Host 'Downloading uv (portable Python manager) to H:...'
    Invoke-WebRequest -Uri 'https://github.com/astral-sh/uv/releases/download/0.13.5/uv-x86_64-pc-windows-msvc.zip' -OutFile $uvZip
    $unpack = Join-Path $runtime 'uv-unpack'
    Expand-Archive -LiteralPath $uvZip -DestinationPath $unpack -Force
    $uvSource = Get-ChildItem -LiteralPath $unpack -Filter 'uv.exe' -Recurse | Select-Object -First 1
    if (!$uvSource) { throw 'Could not find uv.exe in the downloaded archive.' }
    Copy-Item -LiteralPath $uvSource.FullName -Destination $uv -Force
    Remove-Item -LiteralPath $unpack -Recurse -Force
    Remove-Item -LiteralPath $uvZip -Force
}

$python = Join-Path $root '.venv\Scripts\python.exe'
if (!(Test-Path -LiteralPath $python)) {
    Write-Host 'Installing a portable Python 3.12 runtime on H:...'
    & $uv python install 3.12
    if ($LASTEXITCODE -ne 0) { throw 'Python runtime install failed.' }
    & $uv venv --python 3.12 (Join-Path $root '.venv')
    if ($LASTEXITCODE -ne 0) { throw 'Virtual environment creation failed.' }
}

Write-Host 'Installing CPU PyTorch and local model tools on H: (this may take several minutes)...'
& $uv pip install --python $python --index-url 'https://download.pytorch.org/whl/cpu' torch
if ($LASTEXITCODE -ne 0) { throw 'CPU PyTorch install failed.' }
& $uv pip install --python $python -r (Join-Path $root 'requirements.txt')
if ($LASTEXITCODE -ne 0) { throw 'Model runtime package install failed.' }

Write-Host 'Downloading the Qwen chat model to the app folder (about 1 GB)...'
& $python (Join-Path $root 'download_chat_model.py')
if ($LASTEXITCODE -ne 0) { throw 'Qwen model download failed. Run setup again to retry.' }
Write-Host 'Setup complete. Start the app with start-local-ai.bat.' -ForegroundColor Green
