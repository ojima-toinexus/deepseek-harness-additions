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
      default = "${config.home.homeDirectory}/Library/Logs/dsh-serial-agent.log";
      defaultText = lib.literalExpression ''"''${config.home.homeDirectory}/Library/Logs/dsh-serial-agent.log"'';
      description = "File that receives the standard output and error of the agent.";
    };
  };

  config = lib.mkIf cfg.enable {
    # On Linux use the NixOS module: the agent needs the dialout group and
    # device rules that a user service cannot set up.
    assertions = [
      (lib.hm.assertions.assertPlatform "services.dsh-serial-agent" pkgs lib.platforms.darwin)
    ];

    launchd.agents.dsh-serial-agent = {
      enable = true;
      config = {
        ProgramArguments = [
          (lib.getExe cfg.package)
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
