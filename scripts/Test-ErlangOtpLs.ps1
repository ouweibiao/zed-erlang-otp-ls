param()

$ErrorActionPreference = "Stop"

$Root = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path

function Assert-True {
    param(
        [bool]$Condition,
        [string]$Message
    )

    if (-not $Condition) {
        throw $Message
    }
}

function Read-RequiredFile {
    param([string]$RelativePath)

    $path = Join-Path $Root $RelativePath
    Assert-True (Test-Path -LiteralPath $path -PathType Leaf) "Missing required file: $RelativePath"
    return Get-Content -Raw -LiteralPath $path
}

function Assert-Contains {
    param(
        [string]$Value,
        [string]$Expected,
        [string]$Description
    )

    Assert-True $Value.Contains($Expected) "$Description must contain '$Expected'."
}

$manifest = Read-RequiredFile "extension.toml"
Assert-Contains $manifest 'id = "erlang-otp-ls"' "extension.toml"
Assert-Contains $manifest 'name = "Erlang OTP LS"' "extension.toml"
Assert-Contains $manifest "[language_servers.erlang-otp-ls]" "extension.toml"
Assert-Contains $manifest 'language = "Erlang"' "extension.toml"

$cargo = Read-RequiredFile "Cargo.toml"
Assert-Contains $cargo 'name = "zed_erlang_otp_ls"' "Cargo.toml"
Assert-Contains $cargo 'zed_extension_api = "0.7.0"' "Cargo.toml"
Assert-Contains $cargo 'crate-type = ["cdylib"]' "Cargo.toml"

$lib = Read-RequiredFile "src/lib.rs"
Assert-Contains $lib 'LANGUAGE_SERVER_ID: &str = "erlang-otp-ls"' "src/lib.rs"
Assert-Contains $lib 'LspSettings::for_worktree' "src/lib.rs"
Assert-Contains $lib 'worktree.which("erlang_ls")' "src/lib.rs"
Assert-Contains $lib '"--transport"' "src/lib.rs"
Assert-Contains $lib '"stdio"' "src/lib.rs"
Assert-Contains $lib 'lsp.erlang-otp-ls.binary.path' "src/lib.rs"

$windowsSettings = Read-RequiredFile "examples/settings.windows-escript.json"
$directSettings = Read-RequiredFile "examples/settings.path-erlang-ls.json"
foreach ($settingsText in @($windowsSettings, $directSettings)) {
    $settings = $settingsText | ConvertFrom-Json
    Assert-True ($null -ne $settings.lsp.'erlang-otp-ls'.binary.path) "settings example is missing lsp.erlang-otp-ls.binary.path"
    Assert-True ($settings.lsp.'erlang-otp-ls'.binary.arguments -contains "--transport") "settings example is missing --transport"
    Assert-True ($settings.lsp.'erlang-otp-ls'.binary.arguments -contains "stdio") "settings example is missing stdio"
}
Assert-Contains $windowsSettings "escript.exe" "Windows settings example"
Assert-Contains $directSettings '"path": "erlang_ls"' "PATH settings example"

$config = Read-RequiredFile "examples/erlang_ls.config"
Assert-Contains $config 'apps_dirs:' "examples/erlang_ls.config"
Assert-Contains $config '  - "."' "examples/erlang_ls.config"
Assert-Contains $config 'deps_dirs:' "examples/erlang_ls.config"
Assert-Contains $config '  - "deps/*"' "examples/erlang_ls.config"
Assert-Contains $config 'include_dirs:' "examples/erlang_ls.config"
Assert-True ($config -notmatch '(?m)^\s*code_reload\s*:') "examples/erlang_ls.config should omit code_reload for old erlang_ls versions."
Assert-True ($config -notmatch '(?ms)^apps_dirs:\s*(?:\r?\n\s*-\s*"src")') 'apps_dirs must contain application roots, not "src".'

$readme = Read-RequiredFile "README.md"
Assert-Contains $readme "# Erlang OTP LS for Zed" "README.md"
Assert-Contains $readme "Install Dev Extension" "README.md"
Assert-Contains $readme "lsp.erlang-otp-ls" "README.md"
Assert-Contains $readme "erlang_ls.config" "README.md"

$publicFiles = @(
    "extension.toml",
    "Cargo.toml",
    "README.md",
    "src/lib.rs",
    "examples/settings.windows-escript.json",
    "examples/settings.path-erlang-ls.json",
    "examples/erlang_ls.config"
)

foreach ($relativePath in $publicFiles) {
    $content = Read-RequiredFile $relativePath
    Assert-True (-not $content.Contains("idleRPG")) "$relativePath must not contain idleRPG-specific text."
    Assert-True (-not $content.Contains("C:/Users/Administrator")) "$relativePath must not contain local user paths."
}

Write-Host "zed-erlang-otp-ls validation passed."
