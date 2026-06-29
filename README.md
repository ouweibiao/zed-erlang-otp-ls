# Erlang OTP LS for Zed

`Erlang OTP LS` lets Zed run `erlang_ls` with the OTP version selected by your project. It is useful when the language server shipped by another extension does not match your runtime OTP version, especially on Windows or older OTP projects.

This extension provides a language server command entry point only. Install Zed's Erlang syntax extension as well if you need grammar, highlighting, outline, and text objects.

## Name

- Repository: `zed-erlang-otp-ls`
- Extension id: `erlang-otp-ls`
- Display name: `Erlang OTP LS`
- Language server id: `erlang-otp-ls`

## Install Dev Extension

1. Clone this repository.
2. Open Zed.
3. Run `zed: install dev extension` from the command palette.
4. Select the repository directory that contains `extension.toml`.
5. Configure `lsp.erlang-otp-ls.binary` in your Zed settings.

After installing, restart the Erlang workspace or run `editor: restart language server` for Erlang files.

## Future Registry Install

After this repository is public and stable, submit it to the Zed extensions registry. The registry entry should point at this repository and use the extension id `erlang-otp-ls`.

## Configure Direct `erlang_ls`

If `erlang_ls` is on your `PATH`, this extension can find it automatically. You can also make the command explicit:

```json
{
  "lsp": {
    "erlang-otp-ls": {
      "binary": {
        "path": "erlang_ls",
        "arguments": ["--transport", "stdio"]
      }
    }
  }
}
```

## Configure Windows OTP 23 Through `escript.exe`

For OTP-specific `erlang_ls` builds on Windows, launching the escript with the project's OTP `escript.exe` avoids native executable and OTP runtime mismatches:

```json
{
  "lsp": {
    "erlang-otp-ls": {
      "binary": {
        "path": "C:/Program Files/Erlang OTP/erl-23.3.4.20/bin/escript.exe",
        "arguments": [
          "C:/tools/erlang_ls-0.48.1/erlang_ls",
          "--transport",
          "stdio"
        ]
      }
    }
  }
}
```

Use your real OTP install path and your real `erlang_ls` escript path. See `examples/settings.windows-escript.json`.

## Project `erlang_ls.config`

Keep `erlang_ls.config` in your Erlang project, not in this extension. For old `erlang_ls` releases, `apps_dirs` should contain application roots, not raw `src` directories:

```yaml
apps_dirs:
  - "."
deps_dirs:
  - "deps/*"
include_dirs:
  - "include"
```

For review-only use with older `erlang_ls` versions, omit `code_reload` unless you have confirmed the exact format expected by that release.

## Validation

Run the repository shape checks:

```powershell
powershell -ExecutionPolicy Bypass -File scripts\Test-ErlangOtpLs.ps1
```

Run the generic go-to-definition smoke test:

```powershell
node scripts\Test-ErlangLsDefinition.mjs --command "erlang_ls --transport stdio"
```

For Windows OTP 23 through escript:

```powershell
node scripts\Test-ErlangLsDefinition.mjs --command "`"C:/Program Files/Erlang OTP/erl-23.3.4.20/bin/escript.exe`" `"C:/tools/erlang_ls-0.48.1/erlang_ls`" --transport stdio"
```

The smoke test creates a temporary Erlang project and verifies that `textDocument/definition` can jump from `foo:run/0` to `bar:answer/0`.

## How Command Resolution Works

1. Use `lsp.erlang-otp-ls.binary.path` and `arguments` from Zed settings.
2. If no binary path is configured, use `erlang_ls` found in the worktree `PATH`.
3. If neither exists, show an error asking the user to configure `lsp.erlang-otp-ls.binary.path`.

The default arguments for the PATH fallback are `--transport stdio`.
