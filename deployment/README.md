# Deploying the IPP portal by hand

This is the step-by-step manual for putting the **IPP portal** (this repository) live on the COEP production
server by typing every command yourself. It is written for someone doing it for the first time.

The portal is a website made of plain files: you **build** it on the server, then **copy** the result to the
folder nginx serves. Nothing needs restarting, and the live site does not go down.

| Live site | Address |
|---|---|
| Portal | https://sarthi.coeptech.ac.in (`/` sends visitors to `/landing.html`) |
| Staff panel login | https://sarthi.coeptech.ac.in/manage/login |
| API the portal calls | https://api.sarthi.coeptech.ac.in/api/v1 |

The API has its own, longer manual in the `amrutprojects/ipp_api` repository, folder `deployment/`. Read it
for logging in, PM2, the database, settings and passwords. When an update touches **both** the API and the
portal, follow guide 03 there: it includes these portal steps.

> **This repository is public.** No passwords, keys, IP addresses or server IDs belong here. Get the server
> address and your SSH key from the server admin.

## Where things are on the server

| What | Where |
|---|---|
| Code (this repo) | `/opt/apps/ipp_front` |
| Branch deployed | `feature/officer-approvals` (`main` exists but is not what this server runs) |
| Build setting | `/etc/apps/ipp_front.env`: `VITE_API_BASE_URL=https://api.sarthi.coeptech.ac.in/api/v1` |
| Build output | `/opt/apps/ipp_front/dist` |
| Live website files | `/var/www/ipp_front` (owner `deploy`, group `www-data`) |
| nginx site | `/etc/nginx/sites-available/sarthi.coeptech.ac.in.conf` |
| User that owns the code | `deploy` (reach it with `sudo -iu deploy`) |

`VITE_API_BASE_URL` is written **into** the built files, so the portal must be rebuilt whenever that address
changes. The landing page (`public/landing.html`) gets the same address during the build.

## Step 1 · Log in

```bash
ssh -i ~/keys/<KEY_FILE>.pem ubuntu@<SERVER_ADDRESS>
```

(Windows PowerShell: `ssh -i "$env:USERPROFILE\keys\<KEY_FILE>.pem" ubuntu@<SERVER_ADDRESS>`. More help: guide 01
of the API manual.) You are in when the prompt ends with `ubuntu@ip-…:~$`.

Check nobody else is deploying (should print nothing):

```bash
pgrep -af 'deploy-ipp|deploy-lms|npm ci|vite build|tsc -p'
```

## Step 2 · Look at the current state

```bash
sudo -iu deploy
```

```bash
cd /opt/apps/ipp_front
git status
git log -1 --format='%h %cs %s'
```

**Expected:** `On branch feature/officer-approvals`, `nothing to commit, working tree clean`, and a version line.
**Write down the version** (the first word): it is what you go back to if something goes wrong.

If `git status` lists changed files, stop and ask: nobody should edit code on the server.

## Step 3 · See what is new and get it

```bash
git fetch origin
git log --oneline HEAD..origin/feature/officer-approvals
```

One line per new commit; nothing printed means nothing new. Then:

```bash
git pull --ff-only
```

**Expected:** `Fast-forward` and a list of changed files. If it refuses (`Not possible to fast-forward`,
`would be overwritten`), stop: see the API manual's guide 08.

## Step 4 · Install the packages

```bash
npm ci --no-audit --no-fund
```

**Expected** last line like `added 191 packages in 3s`.

## Step 5 · Build

Load the build setting, check it, build:

```bash
set -a; . /etc/apps/ipp_front.env; set +a
echo "$VITE_API_BASE_URL"
npm run build
```

**Expected:** the `echo` prints `https://api.sarthi.coeptech.ac.in/api/v1`, and the build ends with
`✓ built in …s`. A warning about chunks larger than 500 kB is normal. Check the output:

```bash
ls dist
```

**Expected:** `assets`, `index.html`, `landing.html` and a few images.

If the build fails, nothing live has changed. Send the error to the developers.

Go back to the `ubuntu` user:

```bash
exit
```

## Step 6 · Publish

As `ubuntu`. This replaces the live files with the new build and gives nginx permission to read them:

```bash
sudo rsync -a --delete --chown=deploy:www-data --chmod=D2750,F0640 /opt/apps/ipp_front/dist/ /var/www/ipp_front/
```

It prints nothing. Keep the slashes exactly as written (`dist/` and `ipp_front/`). Check the time on the live
file is now:

```bash
sudo ls -l /var/www/ipp_front/index.html
```

## Step 7 · Check in the browser

1. Open https://sarthi.coeptech.ac.in and press **Ctrl+Shift+R** (Windows/Linux) or **Cmd+Shift+R** (Mac).
2. Open https://sarthi.coeptech.ac.in/manage/login: the login form appears.
3. Look at what the developers changed.
4. Log out of the server (`exit`) and tell the team: `IPP portal deployed: <new> (was <old>)`.

---

## Going back to the previous version

As `deploy`, in `/opt/apps/ipp_front`:

```bash
git switch --detach <OLD_VERSION>
npm ci --no-audit --no-fund
set -a; . /etc/apps/ipp_front.env; set +a
npm run build
exit
```

Then publish (step 6). When a fixed version is on GitHub, return to the branch and deploy normally:

```bash
git switch feature/officer-approvals
git pull --ff-only
```

## Switching to another branch

Only when the developers say so. As `deploy`, in `/opt/apps/ipp_front`:

```bash
git fetch origin
git switch <BRANCH>
git pull --ff-only
```

Then steps 4–7. Tell the admin about the new branch name.

## Changing the API address the portal calls

1. As `ubuntu`: `sudo nano /etc/apps/ipp_front.env`, change `VITE_API_BASE_URL=…`, save (Ctrl+O, Enter), quit
   (Ctrl+X).
2. Build (step 5, skip `git pull`) and publish (step 6).
3. The API must allow the portal's address in its `CORS_ORIGINS` setting (`/etc/apps/ipp_api.env`), otherwise
   browsers block the calls. See the API manual, guide 05.

## Showing or hiding "Dissolve approved batch"

1. As `ubuntu`: `sudo nano /etc/apps/ipp_front.env`, set `VITE_DISSOLVE_APPROVED_BATCH=true` to show the button or
   `false` to hide it, save (Ctrl+O, Enter), quit (Ctrl+X).
2. Build (step 5, skip `git pull`) and publish (step 6): the setting is written into the built files.
3. Set `DISSOLVE_APPROVED_BATCH` to the same value in the API and restart it (API manual, guide 05). While the API's is
   off nothing is deleted, whatever the portal shows.

## Problems

| Symptom | Fix |
|---|---|
| The site still shows the old version | hard-refresh (Ctrl+Shift+R); check `sudo ls -l /var/www/ipp_front/index.html` shows the new time |
| `403 Forbidden` or a blank page | files were copied without the right owner: publish again with the exact step 6 command |
| Pages load but every action fails / "CORS" in the browser console | wrong `VITE_API_BASE_URL` at build time, or the API's `CORS_ORIGINS` lacks `https://sarthi.coeptech.ac.in`; check both and rebuild |
| `502 Bad Gateway` on actions | the **API** is down, not the portal: API manual, guide 08 |
| `npm ci` says the lock file is out of sync | the developers must update `package-lock.json` on GitHub |
| `ENOSPC` | the disk is full: API manual, guide 08 |

## The one-command way (for the admin)

After `git pull` as `deploy` (steps 2–3), as `ubuntu`:

```bash
sudo bash -c 'cat /opt/server-setup/scripts/lib.sh /opt/server-setup/scripts/apps/deploy-ipp.sh > /root/deploy-ipp.run && PORTAL_ONLY=1 bash /root/deploy-ipp.run; rm -f /root/deploy-ipp.run'
```

It builds, publishes, checks nginx and the sites, and ends with `### deploy-ipp done`.
