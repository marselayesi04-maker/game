# Arena Mabar — Game Multiplayer Jaringan Lokal (Localhost & Wi-Fi LAN)

Game arena multiplayer real-time (2–8 pemain) dengan dua mode permainan (**Rebut Bintang** dan **Bom Waktu**) yang berjalan lewat server lokal Express + WebSocket pada port `3000`.

## Persiapan di VS Code (Komputer Lokal)

1. Pastikan **Node.js** (versi 20 atau 22+) sudah terpasang di komputer Anda.
2. Buka folder proyek ini di **VS Code** (`File` -> `Open Folder...`).
3. Buka terminal di VS Code (`Ctrl + ~`), lalu jalankan:
   ```bash
   npm install
   ```
4. Jalankan server game:
   ```bash
   npm run dev
   ```
5. Buka browser dan masuk ke:
   ```text
   http://localhost:3000
   ```

## Cara Mabar dengan Teman di Wi-Fi yang Sama

1. Pastikan laptop host (yang menjalankan `npm run dev`) dan HP/laptop teman terhubung ke **Wi-Fi yang sama**.
2. Di halaman lobi game pada laptop host, lihat kotak **Alamat Akses Mabar**, lalu salin alamat IP lokal yang muncul (contoh: `http://192.168.1.10:3000`).
3. Teman Anda cukup membuka alamat IP tersebut di browser HP atau laptop mereka (bukan `localhost`).
4. Buat room di salah satu perangkat, lalu perangkat lain tinggal klik **Gabung** dari daftar **Room Aktif di Jaringan Ini**.

> **Tips Windows Firewall:** Jika teman satu Wi-Fi belum bisa membuka alamat IP laptop Anda, izinkan Node.js / port `3000` saat muncul pop-up Windows Defender Firewall (centang *Private networks*).
