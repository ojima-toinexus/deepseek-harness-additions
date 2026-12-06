# Device patterns that match the common USB serial drivers on each OS.
# Keep these in sync with the defaults in internal/config.
{
  linux = [
    "/dev/ttyUSB*"
    "/dev/ttyACM*"
    "/dev/serial/by-id/*"
  ];
  darwin = [
    "/dev/cu.usbserial*"
    "/dev/cu.usbmodem*"
    "/dev/cu.SLAB_USBtoUART*"
    "/dev/cu.wchusbserial*"
  ];
}
