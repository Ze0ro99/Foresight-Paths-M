# Windows Hermes Docker health recovery

This is a conservative host-side watchdog for the Foresight Hermes SoloHost container.
It is intentionally separate from the container and does not mount the Docker socket
inside Hermes.

## Install

1. Download Watch-HermesDocker.ps1 to a stable folder on the Windows host.
2. Open Windows PowerShell as the same user that runs Docker Desktop.
3. Run:

    Set-ExecutionPolicy -Scope Process Bypass
    .\Watch-HermesDocker.ps1 -InstallTask

The task checks every five minutes while that Windows user is logged in. To remove it:

    .\Watch-HermesDocker.ps1 -UninstallTask

Run a one-time dry check without changing a container:

    .\Watch-HermesDocker.ps1 -DryRun

## What it repairs

- It identifies a single container using the SoloHost pi.ui.primary=true label.
  If that label is absent on an older install, it falls back to the official
  nousresearch/hermes-agent image only when exactly one matching container exists.
- It acts only when the container is still running, Docker reports unhealthy,
  and the last three health probes all failed.
- It restarts only that one Hermes container, only when Windows has at least
  768 MiB of free physical memory.
- It permits at most two watchdog restarts in a rolling 30-minute window.
- It writes a local diagnostic log and never logs environment values or credentials.

## What it deliberately does not do

- It does not restart Docker Desktop or WSL, because doing so can disrupt unrelated
  containers and local services.
- It does not run docker compose down, docker system prune, remove images,
  delete volumes, reset Docker, or edit the user's data.
- It does not pull or upgrade Hermes or models.
- It does not switch model providers or silently rewrite SoloHost-managed .env
  settings. Those settings are owned by the SoloHost install form.
- It cannot fix a broken Docker daemon, unavailable Docker Model Runner, invalid
  credentials, or a damaged Windows/WSL installation. It records the condition
  rather than applying broad host changes.

The log is written to:
%LOCALAPPDATA%\ForesightPaths\HermesDockerWatchdog\watchdog.log


## Existing Windows / WSL memory helpers

The repository also includes host-level resource helpers. These are separate from the
health watchdog and are designed for an explicit one-time application:

1. Inspect the machine and containers without changing them:

       .\scripts\windows\foresight-low-memory.ps1
       .\scripts\windows\apply-docker-memory-caps.ps1

2. Only after reviewing the displayed WSL profile and exact container/image matches,
   apply the hash-guarded WSL profile and backed-up Docker container limits:

       .\scripts\windows\foresight-low-memory.ps1 -ApplyWslLimits
       .\scripts\windows\apply-docker-memory-caps.ps1 -Apply

The WSL profile takes effect the next time WSL starts; these scripts do not stop WSL,
restart Docker Desktop, or restart containers. The Docker helper applies resource
ceilings in place, records a backup, checks immutable image identity and actual current
usage, and rolls back any partial sequence if an update fails. Its targets are a fixed
allowlist of the existing Hermes Web UI, Hermes Agent, and SoloHost gateway; Pi Node,
Stellar/Horizon, DMR, and unrelated containers are excluded.

Rollback Docker memory limits using the backup produced by the helper:

       .\scripts\windows\apply-docker-memory-caps.ps1 -Restore -BackupFile "C:\ServerAutomation\ForesightHomeAgent\Backups\<backup-file>.json"

Restore the WSL profile, if needed, using the ownership- and hash-guarded restore:

       .\scripts\windows\foresight-low-memory.ps1 -RestoreWslLimits

Do not schedule the apply commands every few minutes. Apply them once after the
read-only inspection; use the scheduled watchdog only for bounded health recovery.

## Llama 3.2 on constrained hosts

The SoloHost model form keeps a low-memory model as the default and exposes the
explicit ai/llama3.2:3B-Q4_K_M variant. Docker Hub reports about 2.77 GiB VRAM
for that 3B Q4 variant. A Windows host with 4 GB total RAM and little free memory
should not attempt local Llama 3.2 inference; it should use
ai/smollm2:360M-Q4_K_M at a 2048-token context until the machine has sufficient
headroom. The watchdog warns about this but does not silently change the model.

## Recovery boundary

Docker's restart: unless-stopped handles exited processes. The Compose healthcheck
detects an unresponsive dashboard. The Windows watchdog covers the gap between those
two: a process that remains alive but has become unhealthy. It is a bounded,
single-container recovery action, not an AI agent with permission to repair the host.
