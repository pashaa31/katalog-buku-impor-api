# Katalog Buku Impor Akademik Universitas Tadulako — REST & GraphQL API

Layanan **REST API** dan **GraphQL API** untuk pengelolaan katalog buku referensi impor akademik di lingkungan **Universitas Tadulako**, dibangun menggunakan modul bawaan `http` pada Node.js sesuai standar industri tanpa *framework* eksternal.

Proyek ini dikembangkan untuk memenuhi tugas **Final Project (Project Based 2) — Evaluasi Sub-CPMK 5** pada Mata Kuliah **Rekayasa API (F09252013)**, Program Studi S1-Teknik Informatika, Universitas Tadulako.

---

## Anggota Kelompok 2

| Nama Lengkap | NIM / Stambuk | Peran & Kontribusi Utama |
| :--- | :---: | :--- |
| **Sabina Rahayu** | F5512520071 | Autentikasi, hash password, token, skema GraphQL, dan server HTTP dasar (#1, #2, #3). |
| **Moh. Zulfikar Pulukadang** | F5512520052 | Integrasi Frankfurter API dan Open Library API dengan cache fallback (#5, #6).|
| **Kadek Dwi Mahardika** | F5512520049 | Data awal penulis dan buku (#4). |
| **Pasha Abdul Qadir** | F5512520069 | Kerangka awal, middleware keamanan 401/403, skrip seed-admin, serta versioning /v1 dan /v2 (#7). |

---

## Fitur Utama

* **Dua Paradigma API Terpadu:** Menyediakan endpoint **REST API** (`/v1` dan `/v2`) serta **GraphQL API** (`POST /graphql`) dalam satu server yang berbagi sumber data dan aturan validasi yang sama.
* **Relasi Data Persisten:** Mengelola data buku (`data/books.json`) dan data penulis (`data/authors.json`) dengan relasi *one-to-many* (`authorId`) serta pemeriksaan integritas referensial (`400 Bad Request` dan `409 Conflict`).
* **Keamanan Berlapis:**
  * Validasi kunci aplikasi pada setiap permintaan melalui header `x-api-key`.
  * Registrasi (`POST /auth/register`) dan login (`POST /auth/login`) dengan penyimpanan kata sandi terenkripsi (*cryptographic hash*).
  * Token autentikasi bertanda tangan (*signed Bearer token*) dengan batas waktu kedaluwarsa.
  * Pembatasan hak akses berbasis peran (*Role-Based Access Control*): `user` (hanya akses baca `GET` / `query`) dan `admin` (akses penuh baca & tulis).
* **API Versioning & Deprecation:** Menjalankan `/v1` (*deprecated* dengan struktur harga lama serta header `Deprecation`, `Sunset`, dan `Link`) berdampingan dengan `/v2` (*breaking change* dengan objek bersarang `harga: { nilai, mata_uang }`).
* **Integrasi Dua Public API (Server-Side):**
  * **Frankfurter API:** Konversi harga buku dan kalkulasi total nilai katalog berdasarkan kurs referensi European Central Bank (ECB), dilengkapi *timeout* 5 detik dan *fallback cache* (`data/kurs-cache.json`).
  * **Open Library API:** Pencarian metadata bibliografi buku internasional berdasarkan judul dengan penanganan kegagalan dan *fallback cache*.
* **Dokumentasi OpenAPI & Antarmuka Klien:** Dilengkapi spesifikasi lengkap `openapi.yaml` (OpenAPI v3.0.3), antarmuka web statis (`public/`), serta *client console* berbasis terminal (`client.js`).

---

## Struktur Direktori

```text
katalog-buku-impor-api/
├── data/
│   ├── authors.json                                    # Dataset awal data penulis
│   ├── books.json                                      # Dataset awal katalog buku impor
│   └── users.json                                      # Penyimpanan data akun pengguna & role
├── postman/
│   └── pengujian-api-katalog.postman_collection.json   # Koleksi 14 skenario uji otomatis Postman
├── public/
│   ├── config.js                                       # Konfigurasi koneksi klien web
│   └── index.html                                      # Antarmuka web publik & dashboard admin
├── .env                                                # Konfigurasi environment (PORT, API_KEY, JWT_SECRET)
├── openapi.yaml                                        # Dokumen spesifikasi kontrak API (OpenAPI 3.0.3)
├── package.json                                        # Daftar dependensi & skrip proyek Node.js
├── README.md                                           # Dokumentasi panduan instalasi & penggunaan proyek
├── seed-admin.js                                       # Skrip inisialisasi akun administrator lokal
└── server.js                                           # Kode sumber utama server REST (/v1, /v2) & GraphQL
```

---

## Prasyarat & Instalasi

1. **Prasyarat Sistem:**
   * **Node.js** versi `18.x` atau yang lebih baru (mendukung `fetch` bawaan).
   * **npm** (Node Package Manager).

2. **Kloning Repository dan Instalasi Dependensi:**
   ```bash
   git clone https://github.com/[username-github]/[nama-repository-kelompok].git
   cd [nama-repository-kelompok]
   npm install
   ```

3. **Konfigurasi Environment Variable:**
   Salin berkas `.env.example` menjadi `.env` lalu sesuaikan nilai konfigurasi rahasia Anda:
   ```bash
   cp .env.example .env
   ```
   Contoh isi berkas `.env`:
   ```env
   PORT=3000
   API_KEY=untad-katalog-api-key-2026
   TOKEN_SECRET=kunci-rahasia-penandatanganan-token
   TOKEN_EXPIRES_IN=3600
   ```

4. **Menjalankan Server:**
   ```bash
   node server.js
   ```
   Server akan berjalan pada `http://localhost:3000`.

5. **Menjalankan Client Console (Opsional):**
   Buka terminal baru dan jalankan perintah berikut untuk berinteraksi melalui menu terminal:
   ```bash
   node client.js
   ```

---

## Ringkasan Endpoint API

Seluruh permintaan ke endpoint API wajib menyertakan header `x-api-key: <API_KEY>`. Untuk endpoint terproteksi, sertakan pula header `Authorization: Bearer <token>`.

### 1. Autentikasi (`/auth`)
| Method | Endpoint | Deskripsi | Akses |
| :--- | :--- | :--- | :--- |
| `POST` | `/auth/register` | Mendaftarkan pengguna baru (role default `user`, minimal 8 karakter password). | Publik (API Key) |
| `POST` | `/auth/login` | Memverifikasi kredensial dan menghasilkan token Bearer. | Publik (API Key) |

### 2. REST API Versi 1 (`/v1` — *Deprecated*)
Seluruh respons pada `/v1` menyertakan header `Deprecation: true`, `Sunset: Wed, 30 Jun 2027 23:59:59 GMT`, dan `Link: </v2/...>; rel="successor-version"`.
| Method | Endpoint | Deskripsi | Akses |
| :--- | :--- | :--- | :--- |
| `GET` | `/v1/books` | Mengambil seluruh daftar buku format lama (`price`, `currency`). | `user`, `admin` |
| `GET` | `/v1/books/:id` | Mengambil detail buku format lama berdasarkan ID. | `user`, `admin` |

### 3. REST API Versi 2 (`/v2` — Aktif)
Menggunakan format objek bersarang `harga: { nilai, mata_uang }`.
| Method | Endpoint | Deskripsi | Akses |
| :--- | :--- | :--- | :--- |
| `GET` | `/v2/books` | Mengambil daftar buku (mendukung filter `?category=`). | `user`, `admin` |
| `POST` | `/v2/books` | Menambahkan buku impor baru ke katalog. | `admin` |
| `GET` | `/v2/books/:id` | Mengambil detail satu buku berdasarkan ID. | `user`, `admin` |
| `PUT` | `/v2/books/:id` | Memperbarui seluruh data buku berdasarkan ID. | `admin` |
| `DELETE` | `/v2/books/:id` | Menghapus data buku berdasarkan ID (`204 No Content`). | `admin` |
| `GET` | `/v2/books/:id/konversi` | Mengonversi harga buku ke mata uang target (`?ke=IDR`). | `user`, `admin` |
| `GET` | `/v2/books/nilai-total` | Menghitung total nilai seluruh katalog dalam satu mata uang (`?ke=IDR`). | `user`, `admin` |
| `GET` | `/v2/authors` | Mengambil daftar seluruh penulis. | `user`, `admin` |
| `POST` | `/v2/authors` | Menambahkan data penulis baru. | `admin` |
| `GET` | `/v2/authors/:id` | Mengambil detail satu penulis berdasarkan ID. | `user`, `admin` |
| `PUT` | `/v2/authors/:id` | Memperbarui data penulis berdasarkan ID. | `admin` |
| `DELETE` | `/v2/authors/:id` | Menghapus data penulis (ditolak `409` jika masih memiliki buku). | `admin` |
| `GET` | `/v2/kurs` | Mengecek nilai tukar mata uang langsung via Frankfurter (`?dari=USD&ke=IDR`). | `user`, `admin` |
| `GET` | `/v2/openlibrary` | Mencari metadata buku internasional via Open Library (`?title=`). | `user`, `admin` |

### 4. GraphQL API (`POST /graphql`)
| Operasi | Nama Field | Deskripsi | Akses |
| :--- | :--- | :--- | :--- |
| `Query` | `books`, `book(id)` | Mengambil daftar atau detail buku beserta relasi objek `author`. | `user`, `admin` |
| `Query` | `authors`, `author(id)` | Mengambil daftar atau detail penulis beserta relasi daftar `books`. | `user`, `admin` |
| `Mutation` | `addBook(...)` | Menambahkan data buku baru melalui GraphQL. | `admin` |
| `Mutation` | `addAuthor(...)` | Menambahkan data penulis baru melalui GraphQL. | `admin` |

---

## Dokumentasi & Pengujian

* **OpenAPI Specification:** Dokumentasi lengkap seluruh skema permintaan, respons, dan keamanan tersedia pada berkas [`openapi.yaml`](./openapi.yaml) dan dapat divalidasi menggunakan [Swagger Editor](https://editor.swagger.io/).
* **Pengujian Otomatis:** Pengujian mencakup skenario positif maupun negatif (validasi `401 Unauthorized` tanpa API key/token dan `403 Forbidden` saat role `user` melakukan operasi tulis) menggunakan **Postman Collection Runner**.
* ## Pengujian Otomatis (Postman)

Koleksi pengujian otomatis berisi 14 skenario (positif dan negatif) tersedia pada berkas:
`postman/pengujian-api-katalog.postman_collection.json`

### Cara Menjalankan Pengujian:
1. Jalankan server lokal (`node server.js`).
2. Buka aplikasi **Postman**, klik **Import**, dan pilih berkas `postman/pengujian-api-katalog.postman_collection.json`.
3. Pilih koleksi **Pengujian Final Project API Katalog Buku Impor**, klik **Run**, lalu jalankan melalui **Collection Runner** (hasil: 14 Passed, 0 Failed).
