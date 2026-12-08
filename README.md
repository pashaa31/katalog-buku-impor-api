# Katalog Buku Impor Akademik Universitas Tadulako — REST & GraphQL API

Layanan **REST API** dan **GraphQL API** untuk pengelolaan katalog buku referensi impor akademik di lingkungan **Universitas Tadulako**, dibangun menggunakan modul bawaan `http` pada Node.js sesuai standar industri tanpa *framework* eksternal.

Proyek ini dikembangkan untuk memenuhi tugas **Final Project (Project Based 2) — Evaluasi Sub-CPMK 5** pada Mata Kuliah **Rekayasa API (F09252013)**, Program Studi S1-Teknik Informatika, Universitas Tadulako.

---

## Anggota Kelompok 2

| Nama Lengkap | NIM / Stambuk | Peran & Kontribusi Utama |
| :--- | :---: | :--- |
| **Sabina Rahayu** | F5512520071 | Arsitektur inti server HTTP (`server.js`), validasi input, pengelolaan versi (`/v1` & `/v2`), dan kebijakan *deprecation* (`Sunset` header). |
| **Muh. Zulfikar Pulukadang** | F5512520052 | Integrasi *public API* Frankfurter (`services/frankfurter.js`), penanganan `KursError` & *cache fallback*, konversi harga satuan, dan kalkulasi nilai total katalog. |
| **Kadek Dwi Mahardika** | F5512520049 | Perancangan dan implementasi skema serta resolver GraphQL (`graphql/schema.js`), relasi entitas `authors.json`, dan spesifikasi dokumentasi `openapi.yaml`. |
| **Pasha Abdul Qadir** | F5512520069 | Keamanan berlapis (`apiKey`, *password hashing*, token Bearer, otorisasi *role*), integrasi Open Library API (`services/openlibrary.js`), dan pengujian otomatis Postman. |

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
├── auth/
│   ├── password.js          # Fungsi hashing dan verifikasi kata sandi
│   └── token.js             # Pembuatan dan verifikasi token bertanda tangan
├── data/
│   ├── authors.json         # Penyimpanan data penulis
│   ├── books.json           # Penyimpanan data katalog buku impor
│   ├── kurs-cache.json      # Penyimpanan cadangan (cache) nilai tukar Frankfurter
│   └── users.json           # Penyimpanan akun pengguna dan hash kata sandi
├── graphql/
│   └── schema.js            # Definisi skema dan resolver GraphQL (Query & Mutation)
├── middleware/
│   ├── apiKey.js            # Validasi header x-api-key
│   ├── autentikasi.js       # Validasi header Authorization: Bearer <token>
│   └── otorisasi.js         # Pemeriksaan hak akses berdasarkan role (user / admin)
├── public/                  # Antarmuka web statis untuk pengujian dan demo klien
├── services/
│   ├── frankfurter.js       # Klien HTTP untuk Frankfurter API + penanganan KursError
│   └── openlibrary.js       # Klien HTTP untuk Open Library Search API
├── .env.example             # Contoh konfigurasi environment variable
├── .gitignore               # Pengecualian berkas sensitif (.env, node_modules)
├── client.js                # Aplikasi client console interaktif berbasis terminal
├── openapi.yaml             # Dokumentasi spesifikasi OpenAPI v3.0.3
├── package.json             # Metadata proyek dan daftar dependensi
├── README.md                # Dokumentasi utama repository
└── server.js                # Entry point server HTTP Node.js dan routing utama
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