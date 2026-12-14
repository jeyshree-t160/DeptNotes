# Deploying DeptNotes on Render (Single Web Service)

This guide walks through deploying DeptNotes (`client` + `server`) as a **single Web Service** on Render, sharing one HTTPS origin.

---

## 1. Prerequisites
- A **MongoDB Atlas** cluster (M0 free tier or higher).
- A **GitHub / GitLab** repository containing this project (`client/`, `server/`, root `package.json`).
- A **Render** account.

---

## 2. Prepare MongoDB Atlas
1. In MongoDB Atlas, go to **Database Access** and ensure your database user has `readWrite` permissions on your database.
2. Go to **Network Access** -> **Add IP Address** and allow Render's outbound IPs (or `0.0.0.0/0` if using dynamic Render egress IPs).
3. Copy your SRV connection string (`MONGO_URI`).

---

## 3. Create the Render Web Service
1. In the Render Dashboard, click **New +** -> **Web Service** and connect your repository.
2. Configure the service settings:
   - **Language / Runtime**: `Node`
   - **Root Directory**: *(leave blank — repository root)*
   - **Build Command**: `npm run build`
   - **Start Command**: `npm start`
   - **Health Check Path**: `/api/health`

---

## 4. Attach a Persistent Disk (Private File Storage)
Render's default container filesystem is ephemeral. Attach a Persistent Disk so uploaded PDF/PPT/DOC files survive redeploys:
1. Open your Web Service -> **Disks** -> **Add Disk**.
2. Set:
   - **Name**: `deptnotes-uploads`
   - **Mount Path**: `/var/data/uploads`
   - **Size**: e.g. `10 GB` (adjust to your expected volume)
3. Set `UPLOAD_DIR=/var/data/uploads` in Environment Variables (below). The server automatically creates `quarantine/` and `notes/` inside `UPLOAD_DIR` at startup.

---

## 5. Configure Environment Variables on Render
Under **Environment** -> **Environment Variables**, add:

| Variable | Value / Example |
| :--- | :--- |
| `NODE_ENV` | `production` |
| `MONGO_URI` | Your MongoDB Atlas SRV connection string |
| `JWT_SECRET` | Random 64-character secret (e.g. Render **Generate** button) |
| `JWT_REFRESH_SECRET` | Different random 64-character secret |
| `CSRF_SECRET` | Different random 64-character secret |
| `CLIENT_ORIGIN` | `https://<your-service-name>.onrender.com` (your exact Render HTTPS URL, or custom domain; comma-separate multiple origins if needed) |
| `UPLOAD_DIR` | `/var/data/uploads` |
| `CLAMAV_ENABLED` | `false` *(unless running a ClamAV daemon)* |
| `WATERMARK_ENABLED` | `false` *(or `true`; can also be toggled in Admin Settings)* |
| `SEED_SUPER_ADMIN_NAME` | `Super Admin` |
| `SEED_SUPER_ADMIN_EMAIL` | Your initial Super Admin email |
| `SEED_SUPER_ADMIN_PASSWORD` | Strong initial password (10+ chars, upper, lower, number, symbol) |

> **Security Notes**:
> - `trust proxy` is enabled (`1`) so `req.ip`, rate limiting, and HTTPS proxy headers work behind Render's TLS proxy.
> - Auth and CSRF cookies automatically use `Secure` and `SameSite=Lax` when `NODE_ENV=production`.
> - The built client calls `/api/...` using relative URLs on the same origin, with zero `localhost` references.

---

## 6. Seed Database & Verify Deployment
1. Wait for the first deploy to turn **Live** (Render runs `npm run build`, then `npm start`).
2. Open the **Shell** tab in your Render Web Service and run:
   ```bash
   npm run seed
   ```
   *(If upgrading an existing pre-Stage 2 database, also run `npm run migrate:students`.)*
3. Verify the deployment:
   - Visit `https://<your-service-name>.onrender.com/api/health` -> expects `{"ok":true,"service":"deptnotes-api"}`.
   - Open `https://<your-service-name>.onrender.com`, sign in with your seeded Super Admin credentials, and test uploading/previewing a PDF and checking `Admin Panel`.
