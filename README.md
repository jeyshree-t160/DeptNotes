# DeptNotes — Secure Inter-Department Academic Notes Platform

DeptNotes is a security-focused full-stack web application for sharing academic study materials (`.pdf`, `.ppt`, `.pptx`, `.doc`, `.docx`) across college departments.

---

## Key Features

- **Role-Based Access & Authentication**
  - Roles: `student`, `faculty`, `hod` (Department Admin), and `super_admin`.
  - **Students** register and sign in with a **16-digit numeric register number** (no email required) + password.
  - **Faculty, HOD, and Super Admin** sign in with college email + password.
  - **Department Roster Matching**: Pre-enrolled register numbers imported by an HOD or Super Admin automatically link `name`, `department`, and `batch` and activate on registration; unlisted registrations stay `pending` until approved.
  - **Register-Number Masking**: Full 16-digit register numbers are visible only to the owner and their department's HOD / Super Admin; masked everywhere else (`2403••••••••2053`) and never written unmasked to audit logs or error messages.
  - `bcrypt` (cost 12), strong password policy, 5-attempt lockout, short-lived `httpOnly` JWT cookies with refresh-token rotation + reuse detection, and signed double-submit CSRF protection.

- **Strict Document-Only Upload & Private Storage**
  - Allowed types **only**: `.pdf`, `.ppt`, `.pptx`, `.doc`, `.docx` (max **20 MB**).
  - Validated server-side by extension, real magic bytes (`file-type`), OOXML archive structure (`jszip`), OLE2 signature, and `<svg` checks. Disguised images (such as `.jpg` renamed to `.pdf`) are rejected immediately.
  - Files are stored in a private server directory (`server/uploads/notes/`) using randomized UUID filenames and are **never** served statically.
  - Optional ClamAV malware scanning hook (`CLAMAV_ENABLED=true`).
  - Image-heavy content heuristic flags image-dominated PDF/PPTX/DOCX uploads for administrator review.

- **Central Visibility & Optional PDF Watermarking**
  - Visibility modes: `private`, `department`, `selected_departments`, `all_departments`.
  - Enforced centrally across list, search, detail, preview, download, and comments; unauthorized note access returns `404` to prevent enumeration.
  - Optional PDF download watermarking stamps the downloader's name, department code, and date onto downloaded PDFs, controlled by `WATERMARK_ENABLED` in `.env` and toggled dynamically by the Super Admin.

- **Department & Global Announcements**
  - Faculty and HODs publish announcements scoped to their own department; Super Admins can publish across all or selected departments.
  - Supports audience roles, optional batch filter, `normal`/`important` priority, pinning, scheduling (`scheduled` -> `published`), expiry (`expired`), archiving, and optional validated document attachments.
  - In-app notification bell with unread count and unread feed highlighting.

- **Student Lifecycle Management**
  - Tracks `batch`, `expectedGraduationYear`, `currentSemester`, and `lifecycleStatus` (`active`, `graduated`, `suspended`, `removed`).
  - HODs (within their own department) and Super Admins can filter/export CSVs (no passwords, masked register numbers), promote batches by semester/year, run the **Graduate This Batch** wizard, bulk graduate/remove via CSV or selection, and choose per-action note handling:
    1. **Deactivate** (no login, notes kept)
    2. **Former student** (no login, notes displayed as `"Former student"` with personal details hidden)
    3. **Transfer to department** (no login, notes transferred to the department)
    4. **Permanent delete** (soft-delete with **30-day restore window**, followed by scheduled cleanup purging personal data and deleting or anonymising notes)
  - Requires typing `CONFIRM` for destructive/bulk actions, blocks removal of HOD/Super Admin accounts, and revokes all sessions immediately.

---

## Project Structure

```text
D:\Smart notes\
├── README.md
├── client/                 # React (Vite), React Router, Axios, Tailwind CSS (dark-first UI)
└── server/                 # Node.js, Express 4, Mongoose, Multer, Zod, Jest
    ├── scripts/
    │   ├── seed.js
    │   └── migrateStudents.js
    ├── src/
    ├── tests/
    └── uploads/            # Private file storage (gitignored, not publicly served)
```

---

## Setup & MongoDB Atlas Connection

1. **Configure `server/.env`** (use `server/.env.example` as a template; never commit `.env`):
   - Connect MongoDB Atlas by setting `MONGO_URI` to your Atlas SRV connection string (`mongodb+srv://<user>:<password>@<cluster>.mongodb.net/<dbname>?retryWrites=true&w=majority`).
   - Verify the Atlas connection anytime:
     ```powershell
     cd "D:\Smart notes\server"
     node testdb.js
     ```

2. **Install Dependencies**:
   ```powershell
   cd "D:\Smart notes\server"
   npm install

   cd "D:\Smart notes\client"
   npm install
   ```

3. **Seed Departments & Super Admin**:
   ```powershell
   cd "D:\Smart notes\server"
   npm run seed
   ```
   Creates `CSE`, `CSBS`, `ECE`, and `MECH` departments and one Super Admin account (using `SEED_SUPER_ADMIN_*` from `.env` or dev defaults printed on initial seed).

4. **Migrate Existing Student Accounts (if upgrading from pre-Stage 2)**:
   ```powershell
   cd "D:\Smart notes\server"
   npm run migrate:students
   ```

---

## Environment Variables (`server/.env`)

| Variable | Required | Default | Description |
| :--- | :--- | :--- | :--- |
| `PORT` | Yes | `5000` | Backend HTTP port |
| `NODE_ENV` | No | `development` | `development`, `production`, or `test` |
| `MONGO_URI` | Yes | — | MongoDB Atlas connection string |
| `JWT_SECRET` | Yes | — | Secret key for signing access JWTs (min 16+ chars, 64+ recommended) |
| `JWT_REFRESH_SECRET` | No | Derived from `JWT_SECRET` | Dedicated secret for refresh tokens |
| `CSRF_SECRET` | No | Derived from `JWT_SECRET` | Dedicated HMAC secret for CSRF tokens |
| `CLIENT_ORIGIN` | No | `http://localhost:5173` | Allowed CORS origin for the React client |
| `UPLOAD_DIR` | No | `./uploads` | Private server directory for quarantine & stored files |
| `CLAMAV_ENABLED` | No | `false` | Set `true` to require local ClamAV (`clamscan`) malware scanning |
| `WATERMARK_ENABLED` | No | `false` | Default PDF download watermark toggle (can also be toggled in Admin Settings) |
| `SEED_SUPER_ADMIN_NAME` | No | `Super Admin` | Initial Super Admin name used by `npm run seed` |
| `SEED_SUPER_ADMIN_EMAIL` | No | `admin@deptnotes.edu` | Initial Super Admin email used by `npm run seed` |
| `SEED_SUPER_ADMIN_PASSWORD` | No | `ChangeMe!2026Strong` | Initial Super Admin password used by `npm run seed` |

---

## CSV Formats

### 1. Student Roster Import (`Admin Panel -> Student Roster`)
Header row is optional; columns must appear in order:
```csv
registerNumber,name,department,batch
2403123456782053,Priya Nair,CSE,2024
2403123456782054,Arjun Kumar,ECE,2024
```
- `registerNumber`: exactly 16 numeric digits.
- `department`: department code (e.g., `CSE`) or department ObjectId. HODs may only import for their own department.
- `batch`: 4-digit admission year (`1990`–`2100`).

### 2. Bulk Graduate / Remove CSV (`Admin Panel -> Student Lifecycle`)
One 16-digit register number per line (first column is read if additional columns are present):
```csv
2403123456782053
2403123456782054
```

---

## Running in Development & Production

### Development
Start both processes in separate terminals:
```powershell
# Terminal 1 — Server (http://localhost:5000)
cd "D:\Smart notes\server"
npm run dev

# Terminal 2 — Client (http://localhost:5173)
cd "D:\Smart notes\client"
npm run dev
```

### Production
```powershell
# Build client static assets
cd "D:\Smart notes\client"
npm run build

# Start API server (set NODE_ENV=production and CLIENT_ORIGIN in server/.env)
cd "D:\Smart notes\server"
npm start
```

---

## Running Automated Tests

All server tests use an isolated in-memory MongoDB instance (`mongodb-memory-server`), so your MongoDB Atlas database is never touched:
```powershell
cd "D:\Smart notes\server"
npm test
```

Test suites in `server/tests/`:
- `auth.test.js`: registration approval, HOD scoping, lockout, refresh-token rotation & reuse revocation, CSRF.
- `fileValidation.test.js`: valid document signatures, disguised image rejection (`.jpg` renamed to `.pdf`, `.png` as `.docx`, SVG, plain ZIP), 20 MB cap, private storage, audit logs.
- `permissions.test.js`: all 4 visibility levels and all 4 roles across list, search, view, preview, download, and comments (`404` masking), plus `.env` & Admin PDF watermarking.
- `registerAuth.test.js`: 16-digit register-number validation, duplicates, roster match vs pending, masking (`2403••••••••2053`), generic login errors.
- `announcements.test.js`: cross-department visibility, HOD/author scoping, scheduling, expiry, unread bell count, attachment validation.
- `lifecycle.test.js`: immediate session revocation on graduation/removal, all 4 removal modes, 30-day restore & permanent purge cleanup, batch promotion, `CONFIRM` guard, and safe CSV export.

---

## Limitations of the Image-Heavy Content Check

The heuristic in `server/src/services/imageHeuristicService.js` flags uploads for admin review rather than hard-blocking them, and has known limitations:
- **PDF heuristic**: Inspects uncompressed text operators and FlateDecode content streams against `/Subtype /Image` XObject counts. PDFs using custom font encodings, non-Flate stream filters, or vector-outlined text may appear low-text and trigger false positives; conversely, an image wrapped inside an unsupported encoding might not be flagged.
- **OOXML (`.pptx`, `.docx`)**: Compares media file counts/sizes in `ppt/media/` or `word/media/` against `<a:t>` / `<w:t>` XML text runs. Image-heavy slide decks with legitimate embedded diagrams can be flagged for manual review.
- **Legacy binary (`.doc`, `.ppt`)**: Full OLE2 stream text extraction is not performed, so legacy binary documents rely on magic-byte and virus-scan checks without embedded-image ratio scoring.
