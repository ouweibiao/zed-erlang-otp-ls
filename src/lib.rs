use zed_extension_api::{
    self as zed, settings::LspSettings, LanguageServerId, Result, Worktree,
};

const LANGUAGE_SERVER_ID: &str = "erlang-otp-ls";

struct ErlangOtpLs;

impl zed::Extension for ErlangOtpLs {
    fn new() -> Self {
        Self
    }

    fn language_server_command(
        &mut self,
        language_server_id: &LanguageServerId,
        worktree: &Worktree,
    ) -> Result<zed::Command> {
        if language_server_id.as_ref() != LANGUAGE_SERVER_ID {
            return Err(format!("unknown language server: {language_server_id}"));
        }

        let binary = LspSettings::for_worktree(LANGUAGE_SERVER_ID, worktree)
            .ok()
            .and_then(|settings| settings.binary);

        let args = binary
            .as_ref()
            .and_then(|settings| settings.arguments.clone())
            .unwrap_or_else(default_args);

        if let Some(command) = binary.as_ref().and_then(|settings| settings.path.clone()) {
            return Ok(zed::Command {
                command,
                args,
                env: Default::default(),
            });
        }

        if let Some(command) = worktree.which("erlang_ls") {
            return Ok(zed::Command {
                command,
                args,
                env: Default::default(),
            });
        }

        Err(
            "erlang_otp_ls could not find erlang_ls. Configure lsp.erlang-otp-ls.binary.path in Zed settings, or put erlang_ls on PATH."
                .to_string(),
        )
    }
}

fn default_args() -> Vec<String> {
    vec!["--transport".to_string(), "stdio".to_string()]
}

zed::register_extension!(ErlangOtpLs);
