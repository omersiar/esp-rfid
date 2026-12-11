Import("env")
import os
import shutil

# After a build, copy the firmware into bin/:
#
#   bin/<env>.bin       application image only. Use it for OTA updates through the
#                       web UI, or flash it at 0x10000 on a board that already
#                       has the bootloader and partition table.
#   bin/<env>-full.bin  bootloader + partition table + boot_app0 + application
#                       merged into one image. Flash it at 0x0 on a blank ESP32.

def after_build(source, target, env):
    pioenv = env.subst("$PIOENV")
    build_dir = env.subst("$BUILD_DIR")
    firmware = os.path.join(build_dir, env.subst("${PROGNAME}.bin"))
    os.makedirs("bin", exist_ok=True)
    shutil.copy(firmware, os.path.join("bin", pioenv + ".bin"))

    flash_images = env.Flatten(env.get("FLASH_EXTRA_IMAGES", [])) + [
        "$ESP32_APP_OFFSET",
        firmware,
    ]
    merged = os.path.join("bin", pioenv + "-full.bin")
    env.Execute(
        " ".join(
            [
                '"$PYTHONEXE"',
                '"$OBJCOPY"',
                "--chip", env.BoardConfig().get("build.mcu", "esp32"),
                "merge_bin",
                "-o", '"%s"' % merged,
                "--flash_mode", "dio",
                "--flash_freq", "40m",
                "--flash_size", env.BoardConfig().get("upload.flash_size", "4MB"),
            ]
            + ['"%s"' % env.subst(str(i)) for i in flash_images]
        )
    )

env.AddPostAction("buildprog", after_build)
