# -*- mode: python ; coding: utf-8 -*-

from pathlib import Path

from PyInstaller.utils.hooks import collect_all, collect_data_files, collect_submodules


repo_root = Path(SPECPATH).resolve().parents[1]
entry = repo_root / "apps" / "desktop" / "kingstar_desktop.py"
web_dist = repo_root / "apps" / "web" / "dist"
translate_root = repo_root / "services" / "translate"

datas = [
    (str(web_dist), "web"),
    (str(repo_root / "apps" / "desktop" / "KingStar.ico"), "branding"),
    (str(translate_root / "assets"), "translate/assets"),
    (str(translate_root / "config.yaml"), "translate"),
]
binaries = []
hiddenimports = []

for package in ("start_api", "start_parse", "start_translate"):
    hiddenimports += collect_submodules(package)
    datas += collect_data_files(package)

for package in ("deepseek_harness", "fastmcp", "webview"):
    package_datas, package_binaries, package_hidden = collect_all(package)
    datas += package_datas
    binaries += package_binaries
    hiddenimports += package_hidden

a = Analysis(
    [str(entry)],
    pathex=[
        str(repo_root / "services" / "api" / "src"),
        str(repo_root / "services" / "parse" / "src"),
        str(repo_root / "services" / "translate" / "src"),
    ],
    binaries=binaries,
    datas=datas,
    hiddenimports=hiddenimports,
    hookspath=[],
    hooksconfig={},
    runtime_hooks=[],
    excludes=[],
    noarchive=False,
    optimize=0,
)
pyz = PYZ(a.pure)

exe = EXE(
    pyz,
    a.scripts,
    a.binaries,
    a.datas,
    [],
    name="KingStar",
    icon=str(repo_root / "apps" / "desktop" / "KingStar.ico"),
    debug=False,
    bootloader_ignore_signals=False,
    strip=False,
    upx=True,
    upx_exclude=[],
    runtime_tmpdir=None,
    console=False,
    disable_windowed_traceback=False,
    argv_emulation=False,
    target_arch=None,
    codesign_identity=None,
    entitlements_file=None,
)
