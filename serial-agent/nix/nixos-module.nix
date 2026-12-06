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
    defaultAllow = (import ./default-allow.nix).linux;
  };
  configFile = common.settingsFormat.generate "dsh-serial-agent.json" cfg.settings;
in
{
  options.services.dsh-serial-agent = common.options // {
    deviceAllow = lib.mkOption {
      type = lib.types.listOf lib.types.str;
      default = [
        "char-ttyUSB rw"
        "char-ttyACM rw"
      ];
      description = "DeviceAllow entries for the systemd service.";
    };

    kernelModules = lib.mkOption {
      type = lib.types.listOf lib.types.str;
      default = [
        "usbserial"
        "cdc_acm"
      ];
      description = ''
        Kernel modules loaded at boot before the service starts.
        The drivers register the ttyUSB and ttyACM device groups.
        systemd looks up those groups in deviceAllow only when the service
        starts. A driver loaded after that leaves the rule out of the unit,
        and the service then gets "operation not permitted" on the port.
      '';
    };
  };

  config = lib.mkIf cfg.enable {
    users.groups.dialout = { };

    boot.kernelModules = cfg.kernelModules;

    systemd.services.dsh-serial-agent = {
      description = "dsh-serial-agent serial console gateway";
      wantedBy = [ "multi-user.target" ];
      wants = [
        "network-online.target"
        "systemd-modules-load.service"
      ];
      after = [
        "network-online.target"
        "systemd-modules-load.service"
      ];
      serviceConfig = {
        ExecStart = "${cfg.package}/bin/dsh-serial-agent run --config ${configFile}";
        DynamicUser = true;
        StateDirectory = "dsh-serial-agent";
        SupplementaryGroups = [ "dialout" ];
        Restart = "always";
        RestartSec = 5;
        NoNewPrivileges = true;
        ProtectSystem = "strict";
        ProtectHome = true;
        PrivateTmp = true;
        RestrictAddressFamilies = [
          "AF_INET"
          "AF_INET6"
          "AF_UNIX"
          "AF_NETLINK"
        ];
        DevicePolicy = "closed";
        DeviceAllow = cfg.deviceAllow;
      };
    };
  };
}
