"""Build, incrementally generate, and install all editions on the attached phone."""

import argparse
import hashlib
import os
import re
import shutil
import subprocess
import sys
import zipfile
from contextlib import contextmanager
from pathlib import Path

ROOT = Path(__file__).resolve().parent
PACKAGES = {
    "exporter": "local.kuroshiro.exporter",
    "kuro": "io.github.houars.kuro.debug",
    "shiro": "io.github.houars.shiro.debug",
    "kuro-noisy": "io.github.houars.kuro.noisy.debug",
    "shiro-noisy": "io.github.houars.shiro.noisy.debug",
}


def sdk_path():
    default = Path(os.environ.get("LOCALAPPDATA", Path.home())) / "Android/Sdk"
    sdk = Path(os.environ.get("ANDROID_HOME") or os.environ.get("ANDROID_SDK_ROOT") or default)
    if not (sdk / "platforms/android-35/android.jar").is_file():
        raise RuntimeError("Install Android SDK Platform 35 and set ANDROID_HOME to the SDK directory.")
    return sdk


def java_home():
    candidates = []
    if os.environ.get("JAVA_HOME"):
        candidates.append(Path(os.environ["JAVA_HOME"]))
    program_files = Path(os.environ.get("ProgramFiles", "C:/Program Files"))
    for pattern in ("Microsoft/jdk-17*", "Eclipse Adoptium/jdk-17*", "Java/jdk-17*"):
        candidates.extend(sorted(program_files.glob(pattern), reverse=True))
    candidates.append(program_files / "Android/Android Studio/jbr")
    java = shutil.which("javac")
    if java:
        candidates.append(Path(java).resolve().parent.parent)
    for candidate in candidates:
        executable = candidate / ("bin/java.exe" if os.name == "nt" else "bin/java")
        compiler = executable.with_name(executable.name.replace("java", "javac"))
        if compiler.is_file():
            result = subprocess.run([str(executable), "-version"], capture_output=True, text=True)
            version = re.search(r'version "(\d+)', result.stderr)
            if version and 17 <= int(version[1]) <= 23:
                return candidate
    raise RuntimeError("Install JDK 17 or set JAVA_HOME to a compatible JDK (17–23).")


def build(sdk, *modules):
    env = {**os.environ, "JAVA_HOME": str(java_home()), "ANDROID_HOME": str(sdk)}
    wrapper = ROOT / ("gradlew.bat" if os.name == "nt" else "gradlew")
    command = [str(wrapper)] if os.name == "nt" else ["sh", str(wrapper)]
    print(f"Building {', '.join(modules)}…", flush=True)
    subprocess.run([*command, "--quiet", "--console=plain", *(f":{name}:assembleDebug" for name in modules)],
                   check=True, cwd=ROOT, env=env)


def device_command(sdk, serial):
    adb = shutil.which("adb")
    if adb is None:
        executable = sdk / ("platform-tools/adb.exe" if os.name == "nt" else "platform-tools/adb")
        if not executable.is_file():
            raise RuntimeError("Install Android SDK Platform-Tools to make ADB available.")
        adb = str(executable)
    return [adb, "-s", serial] if serial else [adb]


def adb_text(adb, *arguments):
    return subprocess.check_output([*adb, *arguments]).decode("utf-8", errors="replace").strip()


def installed_apk(adb, user, package):
    result = subprocess.run([*adb, "shell", "pm", "path", "--user", user, package],
                            capture_output=True, text=True)
    return next((line.removeprefix("package:") for line in result.stdout.splitlines()
                 if line.startswith("package:")), None)


def install(adb, user, module):
    apk = ROOT / module / "build/outputs/apk/debug" / f"{module}-debug.apk"
    remote = installed_apk(adb, user, PACKAGES[module])
    if remote:
        checksum = subprocess.run([*adb, "shell", "sha256sum", remote],
                                  capture_output=True, text=True)
        if checksum.returncode == 0 and checksum.stdout.startswith(hashlib.sha256(apk.read_bytes()).hexdigest()):
            print(f"{module.upper()} APK already installed.", flush=True)
            return
    print(f"Installing {module.upper()}…", flush=True)
    subprocess.run([*adb, "install", "--user", user, "-r", str(apk)], check=True)


def export_icons(adb, user):
    from generate import export_entries, normalize_component

    path = ROOT / "launcher-icons.zip"
    print(f"Exporting launcher icons for Android user {user}…", flush=True)
    for _ in range(2):
        result = adb_text(adb, "shell", "am", "instrument", "--user", user, "-w",
                          f"{PACKAGES['exporter']}/.IconExport")
        if "INSTRUMENTATION_CODE: -1" not in result:
            raise RuntimeError(f"Icon export failed on the phone.\n{result}")
        temporary = path.with_suffix(".tmp")
        try:
            with temporary.open("wb") as stream:
                subprocess.run([*adb, "exec-out", "run-as", PACKAGES["exporter"], "--user", user,
                                "cat", "files/launcher-icons.zip"], stdout=stream, check=True)
            with zipfile.ZipFile(temporary) as archive:
                entries = export_entries(archive)
            listed = adb_text(adb, "shell", "cmd", "package", "query-activities",
                              "--user", user, "--components", "-a", "android.intent.action.MAIN",
                              "-c", "android.intent.category.LAUNCHER")
            expected = {normalize_component(line) for line in listed.splitlines() if "/" in line}
            count = re.search(r"(?m)^INSTRUMENTATION_RESULT: exported=(\d+)\s*$", result)
            if count and int(count[1]) == len(entries) and expected == entries.keys():
                temporary.replace(path)
                return path
        finally:
            temporary.unlink(missing_ok=True)
    missing = ", ".join(sorted(expected - entries.keys()))
    extra = ", ".join(sorted(entries.keys() - expected))
    raise RuntimeError(f"The exporter and ADB disagree on launcher activities. "
                       f"Missing [{missing}], extra [{extra}].")


@contextmanager
def update_lock():
    path = ROOT / ".gradle/kuroshiro-update.lock"
    path.parent.mkdir(exist_ok=True)
    with path.open("a+b") as stream:
        if os.name == "nt":
            import msvcrt
            try:
                msvcrt.locking(stream.fileno(), msvcrt.LK_NBLCK, 1)
            except OSError as error:
                raise RuntimeError("An update is already running in this workspace.") from error
        else:
            import fcntl
            try:
                fcntl.flock(stream, fcntl.LOCK_EX | fcntl.LOCK_NB)
            except BlockingIOError as error:
                raise RuntimeError("An update is already running in this workspace.") from error
        yield


def update(args):
    try:
        from generate import generate, PACKS
    except ModuleNotFoundError as error:
        if error.name not in ("PIL", "numpy"):
            raise
        subprocess.run([sys.executable, "-m", "pip", "install", "-r",
                        str(ROOT / "requirements.txt")], check=True)
        from generate import generate, PACKS

    sdk = sdk_path()
    adb = device_command(sdk, args.serial)
    user = adb_text(adb, "shell", "am", "get-current-user")
    if not user.isdecimal():
        raise RuntimeError(f"Could not determine the active Android user: {user}")
    if int(adb_text(adb, "shell", "getprop", "ro.build.version.sdk")) < 33:
        raise RuntimeError("The icon exporter requires Android 13 or newer.")

    build(sdk, "exporter")
    install(adb, user, "exporter")
    missing = [module for module in PACKS
               if not installed_apk(adb, user, PACKAGES[module])]
    if missing:
        # Include the packs' own launcher activities in the first export.
        build(sdk, *missing)
        for module in missing:
            install(adb, user, module)

    generate(export_icons(adb, user), refresh=args.refresh)
    build(sdk, *PACKS)
    for module in PACKS:
        install(adb, user, module)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--serial", help="ADB device serial when multiple devices are connected")
    parser.add_argument("--refresh", action="store_true", help="Regenerate available existing icons")
    args = parser.parse_args()
    try:
        with update_lock():
            update(args)
    except (OSError, RuntimeError, ValueError, zipfile.BadZipFile, subprocess.CalledProcessError) as error:
        sys.exit(f"Update failed: {error}")
