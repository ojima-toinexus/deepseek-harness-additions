self:
{
  config,
  lib,
  pkgs,
  ...
}:

let
  cfg = config.services.dsh-serial-agent;
  common = import ./options.nix {
    inherit self lib pkgs;
    defaultAllow = (import ./default-allow.nix).darwin;
  };
  configFile = common.settingsFormat.generate "dsh-serial-agent.json" cfg.settings;
in
{
  options.services.dsh-serial-agent = common.options // {
    logFile = lib.mkOption {
      type = lib.types.str;
      default = "/tmp/dsh-serial-agent.log";
      description = "File that receives the standard output and error of the agent.";
    };
  };

  config = lib.mkIf cfg.enable {
    launchd.user.agents.dsh-serial-agent = {
      serviceConfig = {
        ProgramArguments = [
          "${cfg.package}/bin/dsh-serial-agent"
          "run"
          "--config"
          (toString configFile)
        ];
        RunAtLoad = true;
        KeepAlive = true;
        StandardOutPath = cfg.logFile;
        StandardErrorPath = cfg.logFile;
        ProcessType = "Background";
      };
    };
  };
}
