# Windows test environment

For a new checkout, follow the [setup instructions](../README.md#clean-windows-checkout). The commands below apply only to the original Windows test machine. The local database binaries and credentials are excluded from Git.

The preview listens on http://127.0.0.1:4173. Two API hubs listen on 4000 and 4001. The frontend connects through 4000. PostgreSQL uses 5448 and Redis uses 6398. The worker runs independently. The preview uses built files. Rebuild after frontend changes.

After a reboot, only on this machine and with these ports free, start the retained databases from the project root.

```powershell
Start-Process -WindowStyle Hidden -FilePath "$PWD\.local\node_modules\@embedded-postgres\windows-x64\native\bin\postgres.exe" -ArgumentList '-D .local/pg -p 5448 -h 127.0.0.1' -RedirectStandardError .local/pg.log
Start-Process -WindowStyle Hidden -WorkingDirectory "$PWD\.local" -FilePath "$PWD\.local\redis\Redis-8.12.2-Windows-x64-msys2\redis-server.exe" -ArgumentList '--port 6398 --bind 127.0.0.1' -RedirectStandardOutput .local/redis.log
```

Wait for both logs to report readiness and run npm.cmd run dev. For the PWA, use npm.cmd run preview in a second terminal with the build present. Start the optional second API in a third terminal by setting $env:PORT='4001' before npm.cmd run api. To return to the standard Compose workflow, use a fresh .env from the example with the Compose ports and its own database credentials. Never point integration tests at a production database.

To stop the hidden project processes inspect them with Get-CimInstance Win32_Process. Match the executable and arguments to the paths and ports above before ending a process. Use pg_ctl stop with the .local/pg data directory and redis-cli -p 6398 shutdown for the databases when those utilities are available.

The [Compose restart check](qa/evidence/docker-verify.json) used separate databases and ports. See the [test results](qa/README.md).
