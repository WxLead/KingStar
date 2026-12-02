# KingStar Desktop

The Windows desktop shell embeds the existing FastAPI + React application with
`pywebview`. MinerU remains an external HTTP service and is configured from the
KingStar settings page.

## Development launch

```powershell
cd services/api
.\.venv\Scripts\python.exe -m pip install -e ../parse -e ../translate -e ".[desktop]"
cd ../..
npm --prefix apps/web run build
.\scripts\desktop-dev.ps1
```

For live frontend updates in the desktop window, start the development server with
`powershell -ExecutionPolicy Bypass -File .\scripts\desktop-dev.ps1 -Watch`.
Keep the window open while editing `apps/web/src`. Vite refreshes the desktop
view after each save. Changes to Python services still require a restart.

Desktop data is stored under `%LOCALAPPDATA%\KingStar` by default. Set
`KINGSTAR_DATA_DIR` to use a different directory during testing.

## Build `KingStar.exe`

```powershell
.\scripts\build-desktop.ps1
```

Output: `apps/desktop/dist/KingStar.exe`.

The first build installs optional dependencies and may take several minutes.
Use `-SkipInstall` for subsequent offline builds when the environment is ready.
