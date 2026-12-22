# CIC Tennis Platform — Server Deployment Guide

> Complete step-by-step instructions to deploy the CIC Tennis Platform
> on a fresh dedicated server that has no connection to the development machine.

---

## What This App Is

A single Express.js server that:
- Serves the **React frontend** (pre-built static files in `dist/`)
- Serves the **REST API** at `/api/*` backed by a local **SQLite** database
- Database file is stored at `data/tennis.db` (auto-created on first start)
- Default port: **3001**

```
Browser → nginx (:80/:443) → Express (:3001) → SQLite (data/tennis.db)
                                    ↓
                              dist/ (static React SPA)
```

---

## Requirements

| Requirement | Version |
|-------------|---------|
| OS | Ubuntu 20.04+ / Debian 11+ / any Linux |
| Node.js | **v24 (LTS)** |
| npm | v10+ (comes with Node.js) |
| nginx | latest (as reverse proxy) |
| PM2 | latest (process manager) |
| Disk space | ~200 MB for app + dependencies |
| RAM | 512 MB minimum |

---

## STEP 1 — Install Node.js

If Node.js is not installed yet:

```bash
curl -fsSL https://deb.nodesource.com/setup_24.x | sudo -E bash -
sudo apt-get install -y nodejs
```

Verify:
```bash
node --version   # should show v24.x.x or higher
npm --version    # should show v10.x.x or higher
```

---

## STEP 2 — Install PM2 and nginx

```bash
sudo npm install -g pm2
sudo apt-get install -y nginx
```

---

## STEP 3 — Upload the Project Files

Copy the **entire project folder** from your development machine to the server.
You can use any method: SCP, SFTP, rsync, USB, or git.

### Option A: Using SCP (from your Windows machine)

Open PowerShell on your development machine and run:
```powershell
scp -r "D:\Tennis platform\*" user@YOUR_SERVER_IP:/opt/tennis-platform/
```
Replace `user` with your SSH username and `YOUR_SERVER_IP` with your server's IP address.

### Option B: Using rsync

```bash
rsync -avz --exclude node_modules --exclude data "D:\Tennis platform\" user@YOUR_SERVER_IP:/opt/tennis-platform/
```

### Option C: Using a ZIP file

1. On your Windows machine, zip the entire `Tennis platform` folder
   (you can exclude `node_modules/` and `data/` to make it smaller)
2. Upload the ZIP to your server using SFTP or any file transfer tool
3. On the server:
```bash
sudo mkdir -p /opt/tennis-platform
cd /opt
sudo unzip tennis-platform.zip -d tennis-platform
```

### Option D: Using Git

If the project is in a Git repository:
```bash
cd /opt
sudo git clone YOUR_REPO_URL tennis-platform
```

---

## STEP 4 — Set Permissions

```bash
# Set ownership (replace 'www-data' with your app user if different)
sudo chown -R $USER:$USER /opt/tennis-platform
cd /opt/tennis-platform
```

---

## STEP 5 — Install Dependencies

```bash
cd /opt/tennis-platform
npm install
```

This installs all Node.js packages including the SQLite driver (`better-sqlite3`)
which compiles a native binary for your server's architecture.

> **Note:** If `better-sqlite3` fails to compile, you may need build tools:
> ```bash
> sudo apt-get install -y build-essential python3
> npm install
> ```

---

## STEP 5.5 — Configure Production Environment (`.env`)

Copy `.env.example` to `.env` and fill in your production secrets:

```bash
cp .env.example .env
```

Key variables:
- `AUTH_SECRET`: Long random hex secret for JWT signing (`openssl rand -hex 32`).
- `APP_URL`: Public URL of your portal (e.g. `https://portal.your-domain.com`) used in password-reset links and payment redirects.
- `RESEND_API_KEY` & `EMAIL_FROM`: Optional Resend credentials for live emails (when empty, emails log safely to SQLite `email_logs`).
- `MOLLIE_API_KEY` or `STRIPE_SECRET_KEY`: Optional live payment gateway keys (when empty, instant simulation mode is active).
- `TIKKIE_API_KEY` / `TIKKIE_APP_TOKEN` / `TIKKIE_SANDBOX=0`: Optional Tikkie (ABN AMRO) payment requests; can also be set under Settings → Billing. Sandbox is the default. The webhook is registered automatically when `APP_URL` is https.

---

## STEP 6 — Build & Verify Before Starting

```bash
npm run build
npm test
```

`npm run build` compiles the React/TypeScript frontend + PWA service worker into `dist/`.
`npm test` runs the isolated automated API & SSE integration suite against a temporary SQLite database.

---

## STEP 7 — Test the Server Manually

Before setting up PM2, do a quick test:

```bash
npm run start
```

You should see:
```
🎾 Tennis API server running on http://0.0.0.0:3001
```

Open another terminal and test:
```bash
curl http://localhost:3001/api/auth/signin \
  -X POST \
  -H "Content-Type: application/json" \
  -d '{"email":"manager@cic.nl","password":"demo123"}'
```

You should get a JSON response with user data. Also test the frontend:
```bash
curl -s -o /dev/null -w "%{http_code}" http://localhost:3001/
```

Should return `200`.

Press **Ctrl+C** to stop the manual test.

---

## STEP 8 — Start with PM2

```bash
cd /opt/tennis-platform

# Create the logs directory
mkdir -p logs

# Start the application
pm2 start ecosystem.config.cjs

# Verify it's running
pm2 status
```

You should see:
```
┌────┬──────────────────────┬──────┬───────┬──────────┐
│ id │ name                 │ mode │ status│ cpu      │
├────┼──────────────────────┼──────┼───────┼──────────┤
│ 0  │ tennis-platform      │ fork │ online│ 0%       │
└────┴──────────────────────┴──────┴───────┴──────────┘
```

### Make PM2 auto-start on reboot

```bash
pm2 save
pm2 startup
```

PM2 will print a command you need to copy and run (it starts with `sudo env PATH=...`).
Run that command, then the app will automatically restart after a server reboot.

### Useful PM2 commands

```bash
pm2 logs tennis-platform       # View live logs
pm2 restart tennis-platform    # Restart the app
pm2 stop tennis-platform       # Stop the app
pm2 monit                      # Real-time monitoring dashboard
```

---

## STEP 9 — Configure nginx

```bash
# Create the nginx config file
sudo nano /etc/nginx/sites-available/tennis-platform
```

Paste the following (replace `your-domain.com` with your actual domain or server IP):

```nginx
server {
    listen 80;
    server_name your-domain.com;

    location / {
        proxy_pass http://127.0.0.1:3001;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection 'upgrade';
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_cache_bypass $http_upgrade;
    }

    location ~* \.(js|css|png|jpg|jpeg|gif|ico|svg|woff2?)$ {
        proxy_pass http://127.0.0.1:3001;
        expires 30d;
        add_header Cache-Control "public, immutable";
    }

    client_max_body_size 10M;
}
```

> **If you don't have a domain** and just want to use the server IP, replace
> `your-domain.com` with `_` (underscore) or your IP address.

Enable the site:
```bash
# Enable the config
sudo ln -s /etc/nginx/sites-available/tennis-platform /etc/nginx/sites-enabled/

# Remove default site (optional)
sudo rm -f /etc/nginx/sites-enabled/default

# Test the config for errors
sudo nginx -t

# If it says "OK", reload nginx
sudo systemctl reload nginx
```

The app is now accessible at **http://your-domain.com** (or **http://YOUR_SERVER_IP**).

---

## STEP 10 — Set Up SSL / HTTPS (Recommended)

If you have a domain name pointed to your server:

```bash
# Install certbot
sudo apt-get install -y certbot python3-certbot-nginx

# Get a certificate (replace with your domain)
sudo certbot --nginx -d your-domain.com

# Follow the prompts — certbot will automatically update your nginx config
```

Certbot sets up auto-renewal automatically. Your site is now accessible via HTTPS.

---

## STEP 11 — Firewall

```bash
sudo ufw allow 22      # SSH
sudo ufw allow 80      # HTTP
sudo ufw allow 443     # HTTPS
sudo ufw --force enable
```

---

## Default Login Accounts

| Email | Password | Role |
|-------|----------|------|
| manager@cic.nl | demo123 | Manager |
| coach@cic.nl | demo123 | Coach |
| speler@cic.nl | demo123 | Player |
| owner@cic.nl | demo123 | Owner |

---

## How to Update the App Later

Run the automated deploy script (installs dependencies, builds `dist/`, runs all integration tests, reloads PM2, and checks `/api/health`):

```bash
cd /opt/tennis-platform
chmod +x deploy.sh
./deploy.sh
```

Public trial-lesson lead capture page: **`https://your-domain.com/proefles`** (accessible without login, managed under **Spelers → Proefles Aanvragen**).

---

## Troubleshooting

### App won't start
```bash
pm2 logs tennis-platform --lines 50    # Check the last 50 log lines
```

### Port 3001 already in use
```bash
sudo lsof -i :3001                     # See what's using the port
sudo kill -9 <PID>                      # Kill that process
pm2 restart tennis-platform
```

### better-sqlite3 compile error
```bash
sudo apt-get install -y build-essential python3
npm rebuild better-sqlite3
pm2 restart tennis-platform
```

### nginx returns 502 Bad Gateway
The Express server isn't running. Check:
```bash
pm2 status                              # Is tennis-platform "online"?
pm2 restart tennis-platform             # Try restarting
pm2 logs tennis-platform                # Check for errors
```

### Database reset
To start fresh with demo data, delete the database and restart:
```bash
rm -f data/tennis.db data/tennis.db-wal data/tennis.db-shm
pm2 restart tennis-platform
```

---

## File Structure on the Server

```
/opt/tennis-platform/
├── dist/                    ← Built React frontend (created by npm run build)
├── data/
│   └── tennis.db            ← SQLite database (auto-created on first start)
├── server/
│   ├── index.ts             ← Express API server
│   ├── db.ts                ← Database connection + schema
│   └── seed.ts              ← Demo data seeding
├── src/                     ← React source (only needed for building)
├── logs/                    ← PM2 log files
├── ecosystem.config.cjs     ← PM2 configuration
├── nginx.conf               ← nginx config template
├── package.json
└── node_modules/
```

---

## Quick Reference

| What | Command |
|------|---------|
| Start the app | `pm2 start ecosystem.config.cjs` |
| Stop the app | `pm2 stop tennis-platform` |
| Restart the app | `pm2 restart tennis-platform` |
| View logs | `pm2 logs tennis-platform` |
| Check status | `pm2 status` |
| Run API test suite | `npm test` |
| Check live health | `curl http://127.0.0.1:3001/api/health` |
| One-command deploy | `./deploy.sh` |
| Public trial page | `/proefles` |
| Rebuild frontend | `npm run build` |
| Download SQLite backup | **Instellingen → Systeem & Ops → Database Backup (.db)** |
| Hourly reminders & SSE | Built into Express (ensure `location /api/stream` is in `nginx.conf`) |
| Reset database | `rm data/tennis.db && pm2 restart tennis-platform` |

---

## Docker Compose & Clean Production Bootstrap

For reproducible container deployments without demo test accounts:

1. Copy `.env.example` to `.env` and configure production secrets:
   ```dotenv
   NODE_ENV=production
   APP_URL=https://portal.jouwclub.nl
   AUTH_SECRET=<random-64-char-secret>
   SEED_DEMO=0
   ADMIN_EMAIL=owner@jouwclub.nl
   ADMIN_PASSWORD=<strong-initial-password>
   ADMIN_NAME=Hoofdbeheerder
   BACKUP_RETENTION_COUNT=14
   ```
2. Build and start with Docker Compose (persists SQLite + rotated backups inside `./data`):
   ```bash
   docker compose up -d --build
   ```
3. Verify `/api/health` and inspect the **Production Go-Live Checklist** + rotated snapshots under **Settings → Systeem & Ops**.
