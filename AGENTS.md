# AGENTS — Instruksi untuk Agent/AI

1. Baca `dokumen_work_flow_program/WORKFLOW.md` dan `dokumen_work_flow_program/RENCANA.md` sebelum bekerja.
2. Setiap perubahan wajib melalui **PLAN → ARSITEKTUR → BUILD**, berhenti di tiap gerbang sampai pemilik proyek menyetujui.
3. **DILARANG `git commit` / `push` / membuat PR** tanpa perintah eksplisit pemilik proyek.
4. Setelah build: jalankan `npm run check`, `npm test`, `npm run test:e2e`, `npm run build`, cek `git status`, bersihkan artefak uji, lalu laporkan status **belum di-commit**.
5. Bila desain berubah saat build, kembali ke gerbang Arsitektur.
6. Temuan baru dicatat dulu di `RENCANA.md` §3 (log keputusan) sebelum dikerjakan.
7. Jangan menulis dokumentasi/rencana ke luar folder proyek; simpan di `dokumen_work_flow_program/`.
8. Bahasa komunikasi & dokumentasi: Indonesia.
